import express from 'express';
import pool from '../db/connection.js';
import { requireUser, requireAdmin } from '../auth.js';

const router = express.Router();

function parsePositiveInt(value) {
  const num = Number(value);
  return Number.isInteger(num) && num > 0 ? num : null;
}

function validateBody(raw, label, maxLength) {
  const body = typeof raw === 'string' ? raw.trim() : '';
  if (!body) {
    return { error: `${label} cannot be empty` };
  }
  if (body.length > maxLength) {
    return { error: `${label} must be ${maxLength} characters or fewer` };
  }
  return { body };
}

// 2.1 Next unfinished session starting from today, with its resolved exercise plan.
router.get('/next-session', requireUser, async (req, res) => {
  const todayParam = typeof req.query.today === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.today)
    ? req.query.today
    : null;

  const [sessions] = await pool.execute(
    `SELECT
         s.\`SessionNumber\`,
         s.\`Date\`,
         s.\`Start_Time\`,
         s.\`End_Time\`,
         wc.\`Calendar_Color\`,
         tp.\`Name\` AS \`PeriodName\`,
         GROUP_CONCAT(t.\`Name\` ORDER BY us.\`TemplateOrder\` SEPARATOR ', ') AS \`Templates\`
     FROM \`WORKOUT_SESSION\` AS s
     JOIN \`WORKOUT_CONTAINER\` AS wc ON wc.\`ContainerID\` = s.\`ContainerID\`
     LEFT JOIN \`TRAINING_PERIOD\` AS tp
         ON tp.\`UserID\` = s.\`PeriodOwnerUserID\`
        AND tp.\`PeriodNumber\` = s.\`PeriodNumber\`
     LEFT JOIN \`USES\` AS us
         ON us.\`SessionOwnerUserID\` = s.\`UserID\`
        AND us.\`SessionNumber\` = s.\`SessionNumber\`
     LEFT JOIN \`WORKOUT_TEMPLATE\` AS t
         ON t.\`UserID\` = us.\`TemplateOwnerUserID\`
        AND t.\`TemplateNumber\` = us.\`TemplateNumber\`
     WHERE s.\`UserID\` = ?
       AND s.\`Is_Completed\` = FALSE
       AND s.\`Date\` >= COALESCE(?, CURRENT_DATE())
     GROUP BY s.\`UserID\`, s.\`SessionNumber\`, wc.\`ContainerID\`, tp.\`Name\`
     ORDER BY s.\`Date\`, s.\`Start_Time\` IS NULL, s.\`Start_Time\`, s.\`SessionNumber\`
     LIMIT 1`,
    [req.userId, todayParam]
  );

  const session = sessions[0];
  if (!session) {
    return res.json(null);
  }

  // Resolve effective exercises: linked templates when USES rows exist, else direct CONTAINS rows.
  const [planRows] = await pool.execute(
    `WITH session_workouts AS (
         SELECT
             0 AS \`TemplateOrder\`,
             NULL AS \`TemplateName\`,
             c.\`WorkoutOrder\`,
             c.\`WorkoutID\`
         FROM \`WORKOUT_SESSION\` AS s
         JOIN \`CONTAINS\` AS c ON c.\`ContainerID\` = s.\`ContainerID\`
         WHERE s.\`UserID\` = ?
           AND s.\`SessionNumber\` = ?
           AND NOT EXISTS (
               SELECT 1 FROM \`USES\` AS u
               WHERE u.\`SessionOwnerUserID\` = s.\`UserID\`
                 AND u.\`SessionNumber\` = s.\`SessionNumber\`
           )

         UNION ALL

         SELECT
             u.\`TemplateOrder\`,
             t.\`Name\` AS \`TemplateName\`,
             c.\`WorkoutOrder\`,
             c.\`WorkoutID\`
         FROM \`USES\` AS u
         JOIN \`WORKOUT_TEMPLATE\` AS t
             ON t.\`UserID\` = u.\`TemplateOwnerUserID\`
            AND t.\`TemplateNumber\` = u.\`TemplateNumber\`
         JOIN \`CONTAINS\` AS c ON c.\`ContainerID\` = t.\`ContainerID\`
         WHERE u.\`SessionOwnerUserID\` = ?
           AND u.\`SessionNumber\` = ?
     )
     SELECT
         sw.\`TemplateOrder\`,
         sw.\`TemplateName\`,
         sw.\`WorkoutOrder\`,
         w.\`WorkoutID\`,
         w.\`Name\` AS \`WorkoutName\`,
         w.\`Description\`,
         e.\`Name\` AS \`ExerciseName\`,
         cw.\`Type\` AS \`CardioType\`,
         cw.\`TargetDuration\`,
         stw.\`WorkoutID\` IS NOT NULL AS \`isStrength\`,
         ps.\`SetNumber\`,
         ps.\`TargetReps\`,
         ps.\`TargetWeight\`
     FROM session_workouts AS sw
     JOIN \`WORKOUT\` AS w ON w.\`WorkoutID\` = sw.\`WorkoutID\`
     LEFT JOIN \`CARDIO_WORKOUT\` AS cw ON cw.\`WorkoutID\` = w.\`WorkoutID\`
     LEFT JOIN \`STRENGTH_WORKOUT\` AS stw ON stw.\`WorkoutID\` = w.\`WorkoutID\`
     JOIN \`EXERCISE\` AS e ON e.\`ExerciseID\` = COALESCE(cw.\`ExerciseID\`, stw.\`ExerciseID\`)
     LEFT JOIN \`PLANNED_SET\` AS ps ON ps.\`WorkoutID\` = stw.\`WorkoutID\`
     ORDER BY sw.\`TemplateOrder\`, sw.\`WorkoutOrder\`, ps.\`SetNumber\``,
    [req.userId, session.SessionNumber, req.userId, session.SessionNumber]
  );

  const workouts = [];
  const bySlot = new Map();
  for (const row of planRows) {
    const slotKey = `${row.TemplateOrder}:${row.WorkoutOrder}:${row.WorkoutID}`;
    let workout = bySlot.get(slotKey);
    if (!workout) {
      workout = {
        TemplateOrder: row.TemplateOrder,
        TemplateName: row.TemplateName,
        WorkoutOrder: row.WorkoutOrder,
        WorkoutID: row.WorkoutID,
        Name: row.WorkoutName,
        Description: row.Description,
        ExerciseName: row.ExerciseName,
        kind: row.isStrength ? 'strength' : 'cardio',
        CardioType: row.CardioType,
        TargetDuration: row.TargetDuration === null ? null : Number(row.TargetDuration),
        sets: [],
      };
      bySlot.set(slotKey, workout);
      workouts.push(workout);
    }
    if (row.SetNumber !== null) {
      workout.sets.push({
        SetNumber: row.SetNumber,
        TargetReps: row.TargetReps,
        TargetWeight: Number(row.TargetWeight),
      });
    }
  }

  res.json({ ...session, workouts });
});

// 4.6 Mark a session complete via stored procedure (validates non-empty plan and planned sets).
router.post('/sessions/:sessionNumber/complete', requireUser, async (req, res) => {
  const sessionNumber = parsePositiveInt(req.params.sessionNumber);
  if (!sessionNumber) {
    return res.status(400).json({ error: 'Invalid session number' });
  }

  try {
    await pool.execute('CALL sp_complete_session(?, ?)', [req.userId, sessionNumber]);
    res.json({ ok: true });
  } catch (err) {
    if (err.sqlState === '45000') { // Custom validation error raised by sp_complete_session.
      const status = err.sqlMessage === 'Session not found' ? 404 : 400;
      return res.status(status).json({ error: err.sqlMessage });
    }
    throw err;
  }
});

// 2.2 Latest community posts, excluding deleted posts, with comment counts.
router.get('/posts', requireUser, async (req, res) => {
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 10, 1), 50);
  const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);

  const [rows] = await pool.execute(
    `SELECT
         p.\`UserID\` AS \`PostOwnerUserID\`,
         p.\`PostNumber\`,
         u.\`Username\`,
         p.\`Body\`,
         p.\`CreatedAt\`,
         (SELECT COUNT(*) FROM \`COMMENT\` AS c
          WHERE c.\`PostOwnerUserID\` = p.\`UserID\`
            AND c.\`PostNumber\` = p.\`PostNumber\`
            AND c.\`DeletedAt\` IS NULL) AS \`CommentCount\`,
         (SELECT COUNT(*) FROM \`COMMENT\` AS c
          WHERE c.\`PostOwnerUserID\` = p.\`UserID\`
            AND c.\`PostNumber\` = p.\`PostNumber\`) AS \`ThreadCount\`
     FROM \`SOCIAL_POST\` AS p
     JOIN \`USER\` AS u ON u.\`UserID\` = p.\`UserID\`
     WHERE p.\`DeletedAt\` IS NULL
     ORDER BY p.\`CreatedAt\` DESC, p.\`UserID\` DESC, p.\`PostNumber\` DESC
     LIMIT ${limit + 1} OFFSET ${offset}`
  );

  const hasMore = rows.length > limit;
  const posts = hasMore ? rows.slice(0, limit) : rows;
  res.json({ posts, hasMore });
});

// Own posts for the Profile tab, newest first, with a count of visible comments.
// Same columns and filter as 2.2, limited to the signed-in user.
router.get('/posts/mine', requireUser, async (req, res) => {
  const [rows] = await pool.execute(
    `SELECT
         p.\`PostNumber\`,
         p.\`Body\`,
         p.\`CreatedAt\`,
         (SELECT COUNT(*) FROM \`COMMENT\` AS c
          WHERE c.\`PostOwnerUserID\` = p.\`UserID\`
            AND c.\`PostNumber\` = p.\`PostNumber\`
            AND c.\`DeletedAt\` IS NULL) AS \`Comments\`
     FROM \`SOCIAL_POST\` AS p
     WHERE p.\`UserID\` = ?
       AND p.\`DeletedAt\` IS NULL
     ORDER BY p.\`CreatedAt\` DESC, p.\`PostNumber\` DESC`,
    [req.userId]
  );
  res.json(rows);
});

// 2.3 Publish a post. Lock the owner row so concurrent posts get distinct PostNumbers.
router.post('/posts', requireUser, async (req, res) => {
  const { body, error } = validateBody(req.body?.body, 'Post', 5000);
  if (error) {
    return res.status(400).json({ error });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [users] = await conn.execute(
      'SELECT `UserID`, `Username` FROM `USER` WHERE `UserID` = ? FOR UPDATE',
      [req.userId]
    );
    if (!users[0]) {
      await conn.rollback();
      req.session.userId = null;
      return res.status(401).json({ error: 'Please sign in' });
    }

    const [numRows] = await conn.execute(
      'SELECT COALESCE(MAX(`PostNumber`), 0) + 1 AS nextNum FROM `SOCIAL_POST` WHERE `UserID` = ?',
      [req.userId]
    );
    const postNumber = numRows[0].nextNum;

    await conn.execute(
      'INSERT INTO `SOCIAL_POST` (`UserID`, `PostNumber`, `Body`, `CreatedAt`) VALUES (?, ?, ?, NOW())',
      [req.userId, postNumber, body]
    );

    const [created] = await conn.execute(
      `SELECT
           p.\`UserID\` AS \`PostOwnerUserID\`,
           p.\`PostNumber\`,
           u.\`Username\`,
           p.\`Body\`,
           p.\`CreatedAt\`,
           0 AS \`CommentCount\`,
           0 AS \`ThreadCount\`
       FROM \`SOCIAL_POST\` AS p
       JOIN \`USER\` AS u ON u.\`UserID\` = p.\`UserID\`
       WHERE p.\`UserID\` = ? AND p.\`PostNumber\` = ?`,
      [req.userId, postNumber]
    );

    await conn.commit();
    res.status(201).json(created[0]);
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
});

// 2.6 Edit own post.
router.put('/posts/:postNumber', requireUser, async (req, res) => {
  const postNumber = parsePositiveInt(req.params.postNumber);
  if (!postNumber) {
    return res.status(400).json({ error: 'Invalid post number' });
  }
  const { body, error } = validateBody(req.body?.body, 'Post', 5000);
  if (error) {
    return res.status(400).json({ error });
  }

  const [result] = await pool.execute(
    `UPDATE \`SOCIAL_POST\`
     SET \`Body\` = ?
     WHERE \`UserID\` = ?
       AND \`PostNumber\` = ?
       AND \`DeletedAt\` IS NULL`,
    [body, req.userId, postNumber]
  );
  if (result.affectedRows === 0) {
    return res.status(404).json({ error: 'Post not found' });
  }
  res.json({ ok: true, Body: body });
});

// 2.6 Remove own post. Rows are kept and hidden so admin records still point somewhere.
router.delete('/posts/:postNumber', requireUser, async (req, res) => {
  const postNumber = parsePositiveInt(req.params.postNumber);
  if (!postNumber) {
    return res.status(400).json({ error: 'Invalid post number' });
  }

  const [result] = await pool.execute(
    `UPDATE \`SOCIAL_POST\`
     SET \`DeletedAt\` = GREATEST(NOW(), \`CreatedAt\`)
     WHERE \`UserID\` = ?
       AND \`PostNumber\` = ?
       AND \`DeletedAt\` IS NULL`,
    [req.userId, postNumber]
  );
  if (result.affectedRows === 0) {
    return res.status(404).json({ error: 'Post not found' });
  }
  res.json({ ok: true });
});

// 2.4 Comment thread for a post, oldest first.
// Deleted comments return '[removed]' instead of their original body so replies stay nested.
router.get('/posts/:ownerId/:postNumber/comments', requireUser, async (req, res) => {
  const ownerId = parsePositiveInt(req.params.ownerId);
  const postNumber = parsePositiveInt(req.params.postNumber);
  if (!ownerId || !postNumber) {
    return res.status(400).json({ error: 'Invalid post reference' });
  }

  const [posts] = await pool.execute(
    'SELECT `UserID` FROM `SOCIAL_POST` WHERE `UserID` = ? AND `PostNumber` = ? AND `DeletedAt` IS NULL',
    [ownerId, postNumber]
  );
  if (posts.length === 0) {
    return res.status(404).json({ error: 'Post not found' });
  }

  const [rows] = await pool.execute(
    `SELECT
         c.\`UserID\`,
         c.\`CommentNumber\`,
         u.\`Username\`,
         c.\`ParentCommentUserID\`,
         c.\`ParentCommentNumber\`,
         CASE WHEN c.\`DeletedAt\` IS NULL THEN c.\`Body\` ELSE '[removed]' END AS \`Body\`,
         c.\`CreatedAt\`,
         c.\`DeletedAt\` IS NOT NULL AS \`isDeleted\`
     FROM \`COMMENT\` AS c
     JOIN \`USER\` AS u ON u.\`UserID\` = c.\`UserID\`
     WHERE c.\`PostOwnerUserID\` = ?
       AND c.\`PostNumber\` = ?
     ORDER BY c.\`CreatedAt\` ASC, c.\`UserID\` ASC, c.\`CommentNumber\` ASC`,
    [ownerId, postNumber]
  );

  res.json(rows.map((row) => ({ ...row, isDeleted: Boolean(row.isDeleted) })));
});

// 2.5 Comment on a post or reply to an existing comment on the same post.
router.post('/posts/:ownerId/:postNumber/comments', requireUser, async (req, res) => {
  const ownerId = parsePositiveInt(req.params.ownerId);
  const postNumber = parsePositiveInt(req.params.postNumber);
  if (!ownerId || !postNumber) {
    return res.status(400).json({ error: 'Invalid post reference' });
  }
  const { body, error } = validateBody(req.body?.body, 'Comment', 2000);
  if (error) {
    return res.status(400).json({ error });
  }

  const rawParentUser = req.body?.parentCommentUserId;
  const rawParentNum = req.body?.parentCommentNumber;
  const hasParentUser = rawParentUser !== undefined && rawParentUser !== null && rawParentUser !== '';
  const hasParentNum = rawParentNum !== undefined && rawParentNum !== null && rawParentNum !== '';

  if (hasParentUser !== hasParentNum) {
    return res.status(400).json({ error: 'Both parent comment fields are required for a reply' });
  }

  let parentUserId = null;
  let parentNumber = null;
  if (hasParentUser) {
    parentUserId = parsePositiveInt(rawParentUser);
    parentNumber = parsePositiveInt(rawParentNum);
    if (!parentUserId || !parentNumber) {
      return res.status(400).json({ error: 'Invalid parent comment reference' });
    }
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [users] = await conn.execute(
      'SELECT `UserID` FROM `USER` WHERE `UserID` = ? FOR UPDATE',
      [req.userId]
    );
    if (!users[0]) {
      await conn.rollback();
      req.session.userId = null;
      return res.status(401).json({ error: 'Please sign in' });
    }

    const [posts] = await conn.execute(
      'SELECT `UserID` FROM `SOCIAL_POST` WHERE `UserID` = ? AND `PostNumber` = ? AND `DeletedAt` IS NULL',
      [ownerId, postNumber]
    );
    if (posts.length === 0) {
      await conn.rollback();
      return res.status(404).json({ error: 'Post not found or was removed' });
    }

    if (parentUserId !== null) {
      const [parents] = await conn.execute(
        `SELECT \`PostOwnerUserID\`, \`PostNumber\`, \`DeletedAt\`
         FROM \`COMMENT\`
         WHERE \`UserID\` = ? AND \`CommentNumber\` = ?`,
        [parentUserId, parentNumber]
      );
      if (parents.length === 0) {
        await conn.rollback();
        return res.status(404).json({ error: 'Parent comment not found' });
      }
      if (parents[0].PostOwnerUserID !== ownerId || parents[0].PostNumber !== postNumber) {
        await conn.rollback();
        return res.status(400).json({ error: 'Parent comment belongs to a different post' });
      }
      if (parents[0].DeletedAt !== null) {
        await conn.rollback();
        return res.status(400).json({ error: 'Cannot reply to a removed comment' });
      }
    }

    const [numRows] = await conn.execute(
      'SELECT COALESCE(MAX(`CommentNumber`), 0) + 1 AS nextNum FROM `COMMENT` WHERE `UserID` = ?',
      [req.userId]
    );
    const commentNumber = numRows[0].nextNum;

    await conn.execute(
      `INSERT INTO \`COMMENT\`
         (\`UserID\`, \`CommentNumber\`, \`PostOwnerUserID\`, \`PostNumber\`,
          \`ParentCommentUserID\`, \`ParentCommentNumber\`, \`Body\`, \`CreatedAt\`)
       VALUES (?, ?, ?, ?, ?, ?, ?, NOW())`,
      [req.userId, commentNumber, ownerId, postNumber, parentUserId, parentNumber, body]
    );

    const [created] = await conn.execute(
      `SELECT
           c.\`UserID\`,
           c.\`CommentNumber\`,
           u.\`Username\`,
           c.\`ParentCommentUserID\`,
           c.\`ParentCommentNumber\`,
           c.\`Body\`,
           c.\`CreatedAt\`,
           FALSE AS \`isDeleted\`
       FROM \`COMMENT\` AS c
       JOIN \`USER\` AS u ON u.\`UserID\` = c.\`UserID\`
       WHERE c.\`UserID\` = ? AND c.\`CommentNumber\` = ?`,
      [req.userId, commentNumber]
    );

    await conn.commit();
    res.status(201).json({ ...created[0], isDeleted: false });
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
});

// 2.6 Edit own comment.
router.put('/comments/:commentNumber', requireUser, async (req, res) => {
  const commentNumber = parsePositiveInt(req.params.commentNumber);
  if (!commentNumber) {
    return res.status(400).json({ error: 'Invalid comment number' });
  }
  const { body, error } = validateBody(req.body?.body, 'Comment', 2000);
  if (error) {
    return res.status(400).json({ error });
  }

  const [result] = await pool.execute(
    `UPDATE \`COMMENT\` AS c
     JOIN \`SOCIAL_POST\` AS p
       ON p.\`UserID\` = c.\`PostOwnerUserID\`
      AND p.\`PostNumber\` = c.\`PostNumber\`
     SET c.\`Body\` = ?
     WHERE c.\`UserID\` = ?
       AND c.\`CommentNumber\` = ?
       AND c.\`DeletedAt\` IS NULL
       AND p.\`DeletedAt\` IS NULL`,
    [body, req.userId, commentNumber]
  );
  if (result.affectedRows === 0) {
    return res.status(404).json({ error: 'Comment not found' });
  }
  res.json({ ok: true, Body: body });
});

// 2.6 Remove own comment. Replies to it stay visible beneath [removed].
router.delete('/comments/:commentNumber', requireUser, async (req, res) => {
  const commentNumber = parsePositiveInt(req.params.commentNumber);
  if (!commentNumber) {
    return res.status(400).json({ error: 'Invalid comment number' });
  }

  const [result] = await pool.execute(
    `UPDATE \`COMMENT\` AS c
     JOIN \`SOCIAL_POST\` AS p
       ON p.\`UserID\` = c.\`PostOwnerUserID\`
      AND p.\`PostNumber\` = c.\`PostNumber\`
     SET c.\`DeletedAt\` = GREATEST(NOW(), c.\`CreatedAt\`)
     WHERE c.\`UserID\` = ?
       AND c.\`CommentNumber\` = ?
       AND c.\`DeletedAt\` IS NULL
       AND p.\`DeletedAt\` IS NULL`,
    [req.userId, commentNumber]
  );
  if (result.affectedRows === 0) {
    return res.status(404).json({ error: 'Comment not found' });
  }
  res.json({ ok: true });
});

// 5.2 + 5.4 Admin edit another user's post and record the MANAGES_POST association.
router.put('/admin/posts/:ownerId/:postNumber', requireAdmin, async (req, res) => {
  const ownerId = parsePositiveInt(req.params.ownerId);
  const postNumber = parsePositiveInt(req.params.postNumber);
  if (!ownerId || !postNumber) {
    return res.status(400).json({ error: 'Invalid post reference' });
  }
  const { body, error } = validateBody(req.body?.body, 'Post', 5000);
  if (error) {
    return res.status(400).json({ error });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [result] = await conn.execute(
      `UPDATE \`SOCIAL_POST\`
       SET \`Body\` = ?
       WHERE \`UserID\` = ?
         AND \`PostNumber\` = ?
         AND \`DeletedAt\` IS NULL`,
      [body, ownerId, postNumber]
    );
    if (result.affectedRows === 0) {
      await conn.rollback();
      return res.status(404).json({ error: 'Post not found' });
    }

    if (ownerId !== req.userId) {
      await conn.execute(
        'INSERT IGNORE INTO `MANAGES_POST` (`AdminUserID`, `PostOwnerUserID`, `PostNumber`) VALUES (?, ?, ?)',
        [req.userId, ownerId, postNumber]
      );
    }

    await conn.commit();
    res.json({ ok: true, Body: body });
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
});

// 5.2 + 5.4 Admin remove a post using the stored procedure that also records MANAGES_POST.
router.delete('/admin/posts/:ownerId/:postNumber', requireAdmin, async (req, res) => {
  const ownerId = parsePositiveInt(req.params.ownerId);
  const postNumber = parsePositiveInt(req.params.postNumber);
  if (!ownerId || !postNumber) {
    return res.status(400).json({ error: 'Invalid post reference' });
  }

  if (ownerId === req.userId) {
    const [result] = await pool.execute(
      `UPDATE \`SOCIAL_POST\`
       SET \`DeletedAt\` = GREATEST(NOW(), \`CreatedAt\`)
       WHERE \`UserID\` = ? AND \`PostNumber\` = ? AND \`DeletedAt\` IS NULL`,
      [req.userId, postNumber]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Post not found' });
    }
    return res.json({ ok: true });
  }

  try {
    await pool.execute('CALL sp_admin_remove_post(?, ?, ?)', [req.userId, ownerId, postNumber]);
    res.json({ ok: true });
  } catch (err) {
    if (err.sqlState === '45000') {
      const status = err.sqlMessage === 'Admin access required' ? 403 : 404;
      return res.status(status).json({ error: err.sqlMessage });
    }
    throw err;
  }
});

// 5.3 + 5.5 Admin edit another user's comment and record the MANAGES_COMMENT association.
router.put('/admin/comments/:ownerId/:commentNumber', requireAdmin, async (req, res) => {
  const ownerId = parsePositiveInt(req.params.ownerId);
  const commentNumber = parsePositiveInt(req.params.commentNumber);
  if (!ownerId || !commentNumber) {
    return res.status(400).json({ error: 'Invalid comment reference' });
  }
  const { body, error } = validateBody(req.body?.body, 'Comment', 2000);
  if (error) {
    return res.status(400).json({ error });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [result] = await conn.execute(
      `UPDATE \`COMMENT\` AS c
       JOIN \`SOCIAL_POST\` AS p
         ON p.\`UserID\` = c.\`PostOwnerUserID\`
        AND p.\`PostNumber\` = c.\`PostNumber\`
       SET c.\`Body\` = ?
       WHERE c.\`UserID\` = ?
         AND c.\`CommentNumber\` = ?
         AND c.\`DeletedAt\` IS NULL
         AND p.\`DeletedAt\` IS NULL`,
      [body, ownerId, commentNumber]
    );
    if (result.affectedRows === 0) {
      await conn.rollback();
      return res.status(404).json({ error: 'Comment not found' });
    }

    if (ownerId !== req.userId) {
      await conn.execute(
        'INSERT IGNORE INTO `MANAGES_COMMENT` (`AdminUserID`, `CommentOwnerUserID`, `CommentNumber`) VALUES (?, ?, ?)',
        [req.userId, ownerId, commentNumber]
      );
    }

    await conn.commit();
    res.json({ ok: true, Body: body });
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
});

// 5.3 + 5.5 Admin remove a comment using the stored procedure that also records MANAGES_COMMENT.
router.delete('/admin/comments/:ownerId/:commentNumber', requireAdmin, async (req, res) => {
  const ownerId = parsePositiveInt(req.params.ownerId);
  const commentNumber = parsePositiveInt(req.params.commentNumber);
  if (!ownerId || !commentNumber) {
    return res.status(400).json({ error: 'Invalid comment reference' });
  }

  if (ownerId === req.userId) {
    const [result] = await pool.execute(
      `UPDATE \`COMMENT\` AS c
       JOIN \`SOCIAL_POST\` AS p
         ON p.\`UserID\` = c.\`PostOwnerUserID\`
        AND p.\`PostNumber\` = c.\`PostNumber\`
       SET c.\`DeletedAt\` = GREATEST(NOW(), c.\`CreatedAt\`)
       WHERE c.\`UserID\` = ? AND c.\`CommentNumber\` = ?
         AND c.\`DeletedAt\` IS NULL AND p.\`DeletedAt\` IS NULL`,
      [req.userId, commentNumber]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Comment not found' });
    }
    return res.json({ ok: true });
  }

  try {
    await pool.execute('CALL sp_admin_remove_comment(?, ?, ?)', [req.userId, ownerId, commentNumber]);
    res.json({ ok: true });
  } catch (err) {
    if (err.sqlState === '45000') {
      const status = err.sqlMessage === 'Admin access required' ? 403 : 404;
      return res.status(status).json({ error: err.sqlMessage });
    }
    throw err;
  }
});

export default router;
