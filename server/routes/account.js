import express from 'express';
import bcrypt from 'bcryptjs';
import pool from '../db/connection.js';
import { requireUser } from '../auth.js';

const router = express.Router();

// 1.1 Register account
router.post('/register', async (req, res) => {
  const username = (req.body?.username ?? '').trim();
  const password = req.body?.password ?? '';
  const birthDate = req.body?.birthDate;

  if (!username || username.length > 80) {
    return res.status(400).json({ error: 'Username must be 1 to 80 characters' });
  }
  if (password.length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters' });
  }
  if (!birthDate) {
    return res.status(400).json({ error: 'Birth date is required' });
  }

  const hash = await bcrypt.hash(password, 10);
  // Store hash in your password DB
  try {
    const [result] = await pool.execute(
      'INSERT INTO `USER` (`Username`, `Password_Hash`, `Birth_Date`) VALUES (?, ?, ?)',
      [username, hash, birthDate]
    );
    req.session.userId = result.insertId;
    res.status(201).json({ userId: result.insertId, username, isAdmin: false });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'That username is taken' });
    }
    throw err;
  }
});

// 1.2 Sign in, plus 5.1 admin check
router.post('/login', async (req, res, next) => {
  // login logic to validate req.body.username and req.body.password
  const [rows] = await pool.execute(
    `SELECT u.UserID, u.Username, u.Password_Hash, a.UserID IS NOT NULL AS isAdmin
     FROM \`USER\` AS u
     LEFT JOIN \`ADMIN\` AS a ON a.UserID = u.UserID
     WHERE u.Username = ?`,
    [req.body?.username ?? '']
  );
  const user = rows[0];
  const ok = user && await bcrypt.compare(req.body?.password ?? '', user.Password_Hash);
  if (!ok) {
    return res.status(401).json({ error: 'Wrong username or password' });
  }

  // regenerate the session, which is good practice to help
  // guard against forms of session fixation
  req.session.regenerate((err) => {
    if (err) return next(err);

    // store user information in session, typically a user id
    req.session.userId = user.UserID;
    res.json({ userId: user.UserID, username: user.Username, isAdmin: Boolean(user.isAdmin) });
  });
});

router.post('/logout', (req, res, next) => {
  // logout logic

  // clear the user from the session object and save.
  // this will ensure that re-using the old session id
  // does not have a logged in user
  req.session.userId = null;
  req.session.save((err) => {
    if (err) return next(err);

    // regenerate the session, which is good practice to help
    // guard against forms of session fixation
    req.session.regenerate((err) => {
      if (err) return next(err);
      res.json({ ok: true });
    });
  });
});

// Who is signed in? The app calls this on page load to stay logged in after a refresh.
router.get('/me', requireUser, async (req, res) => {
  const [rows] = await pool.execute(
    `SELECT u.UserID, u.Username, a.UserID IS NOT NULL AS isAdmin
     FROM \`USER\` AS u
     LEFT JOIN \`ADMIN\` AS a ON a.UserID = u.UserID
     WHERE u.UserID = ?`,
    [req.userId]
  );
  const user = rows[0];
  if (!user) {
    req.session.userId = null;
    return res.status(401).json({ error: 'Please sign in' });
  }
  res.json({ userId: user.UserID, username: user.Username, isAdmin: Boolean(user.isAdmin) });
});

// 1.3 View profile, with a count of completed sessions (and the 5.1 admin check from /me)
// The extra counts fill the stat cards on the Profile tab.
const profileSql = `
SELECT
    u.\`Username\`,
    u.\`Birth_Date\`,
    COUNT(s.\`SessionNumber\`) AS \`CompletedSessions\`,
    a.UserID IS NOT NULL AS isAdmin,
    (SELECT COUNT(*) FROM \`WORKOUT_SESSION\` WHERE \`UserID\` = u.\`UserID\` AND \`Is_Completed\` = FALSE AND \`Date\` >= CURRENT_DATE()) AS \`UpcomingSessions\`,
    (SELECT COUNT(*) FROM \`WORKOUT_TEMPLATE\` WHERE \`UserID\` = u.\`UserID\` AND \`ArchivedAt\` IS NULL) AS \`ActiveTemplates\`,
    (SELECT COUNT(*) FROM \`TRAINING_PERIOD\` WHERE \`UserID\` = u.\`UserID\`) AS \`TrainingPeriods\`,
    (SELECT COUNT(*) FROM \`SOCIAL_POST\` WHERE \`UserID\` = u.\`UserID\` AND \`DeletedAt\` IS NULL) AS \`Posts\`
FROM \`USER\` AS u
LEFT JOIN \`WORKOUT_SESSION\` AS s
    ON s.\`UserID\` = u.\`UserID\`
   AND s.\`Is_Completed\` = TRUE
LEFT JOIN \`ADMIN\` AS a ON a.UserID = u.UserID
WHERE u.\`UserID\` = ?
GROUP BY u.\`UserID\`, u.\`Username\`, u.\`Birth_Date\`, a.UserID`;

router.get('/profile', requireUser, async (req, res) => {
  const [rows] = await pool.execute(profileSql, [req.userId]);
  if (!rows[0]) {
    req.session.userId = null;
    return res.status(401).json({ error: 'Please sign in' });
  }
  res.json(rows[0]);
});

// 1.3 Edit profile
router.put('/profile', requireUser, async (req, res) => {
  const username = (req.body?.username ?? '').trim();
  const birthDate = req.body?.birthDate;

  if (!username || username.length > 80) {
    return res.status(400).json({ error: 'Username must be 1 to 80 characters' });
  }
  if (!birthDate) {
    return res.status(400).json({ error: 'Birth date is required' });
  }

  try {
    await pool.execute(
      `UPDATE \`USER\`
       SET \`Username\` = ?, \`Birth_Date\` = ?
       WHERE \`UserID\` = ?`,
      [username, birthDate, req.userId]
    );
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'That username is taken' });
    }
    throw err;
  }

  const [rows] = await pool.execute(profileSql, [req.userId]);
  res.json(rows[0]);
});

// Profile activity: training periods that include today, and the 5 latest sessions.
// Templates is NULL for a standalone session (its workouts are linked directly).
router.get('/profile/activity', requireUser, async (req, res) => {
  const [periods] = await pool.execute(
    `SELECT \`Name\`, \`StartDate\`, \`EndDate\`, \`Calendar_Color\`
     FROM \`TRAINING_PERIOD\`
     WHERE \`UserID\` = ?
       AND CURRENT_DATE() BETWEEN \`StartDate\` AND \`EndDate\`
     ORDER BY \`StartDate\``,
    [req.userId]
  );
  const [sessions] = await pool.execute(
    `SELECT
         s.\`SessionNumber\`,
         s.\`Date\`,
         s.\`Start_Time\`,
         s.\`End_Time\`,
         s.\`Is_Completed\`,
         wc.\`Calendar_Color\`,
         GROUP_CONCAT(t.\`Name\` ORDER BY us.\`TemplateOrder\` SEPARATOR ', ') AS \`Templates\`
     FROM \`WORKOUT_SESSION\` AS s
     JOIN \`WORKOUT_CONTAINER\` AS wc ON wc.\`ContainerID\` = s.\`ContainerID\`
     LEFT JOIN \`USES\` AS us
         ON us.\`SessionOwnerUserID\` = s.\`UserID\`
        AND us.\`SessionNumber\` = s.\`SessionNumber\`
     LEFT JOIN \`WORKOUT_TEMPLATE\` AS t
         ON t.\`UserID\` = us.\`TemplateOwnerUserID\`
        AND t.\`TemplateNumber\` = us.\`TemplateNumber\`
     WHERE s.\`UserID\` = ?
     GROUP BY s.\`UserID\`, s.\`SessionNumber\`, wc.\`ContainerID\`
     ORDER BY s.\`Date\` DESC, s.\`Start_Time\` DESC
     LIMIT 5`,
    [req.userId]
  );
  res.json({ periods, sessions });
});

// Change password. Same checks as sign in (bcrypt.compare) and register (length, bcrypt.hash).
router.put('/password', requireUser, async (req, res) => {
  const currentPassword = req.body?.currentPassword ?? '';
  const newPassword = req.body?.newPassword ?? '';

  const [rows] = await pool.execute(
    'SELECT `Password_Hash` FROM `USER` WHERE `UserID` = ?',
    [req.userId]
  );
  if (!rows[0]) {
    req.session.userId = null;
    return res.status(401).json({ error: 'Please sign in' });
  }
  const ok = await bcrypt.compare(currentPassword, rows[0].Password_Hash);
  if (!ok) {
    return res.status(401).json({ error: 'Current password is wrong' });
  }
  if (newPassword.length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters' });
  }

  const hash = await bcrypt.hash(newPassword, 10);
  // Store hash in your password DB
  await pool.execute(
    'UPDATE `USER` SET `Password_Hash` = ? WHERE `UserID` = ?',
    [hash, req.userId]
  );
  res.json({ ok: true });
});

export default router;
