import express from 'express';
import pool from '../db/connection.js';
import { requireUser } from '../auth.js';

const router = express.Router();

// 4.1 Calendar sessions for the selected date range.
// Call it like /api/sessions?from=2026-11-01&to=2026-12-01 (from is included, to is not).
router.get('/sessions', requireUser, async (req, res) => {
  const [rows] = await pool.execute(
    `SELECT
         s.\`SessionNumber\`,
         (SELECT c.WorkoutID FROM CONTAINS c WHERE c.ContainerID = s.ContainerID ORDER BY c.WorkoutOrder LIMIT 1) AS WorkoutID,
         s.\`Name\`,
         s.\`Date\`,
         s.\`Start_Time\`,
         s.\`End_Time\`,
         s.\`Is_Completed\`,
         s.\`PeriodNumber\`,
         wc.\`Calendar_Color\`
     FROM \`WORKOUT_SESSION\` AS s
     NATURAL JOIN \`WORKOUT_CONTAINER\` AS wc
     WHERE s.\`UserID\` = ?
       AND s.\`Date\` >= ?
       AND s.\`Date\` < ?
     ORDER BY s.\`Date\`, s.\`Start_Time\` IS NULL, s.\`Start_Time\``,
    [req.userId, req.query.from ?? '', req.query.to ?? '']
  );
  res.json(rows);
});

// A session stores ordered links to saved workouts and templates. Older clients can
// omit either list when changing session details to preserve the existing links.
async function savePlan(connection, userId, sessionId, containerId, { workoutIds, templateNumbers }) {
  for (const ids of [workoutIds, templateNumbers]) {
    if (ids !== undefined && (!Array.isArray(ids) || ids.some(id => !Number.isSafeInteger(id) || id <= 0) || new Set(ids).size !== ids.length)) {
      throw Object.assign(new Error('Select each workout or template only once.'), { status: 400 });
    }
  }

  if (workoutIds !== undefined) {
    if (workoutIds.length) {
      const [owned] = await connection.query('SELECT WorkoutID FROM WORKOUT WHERE UserID = ? AND WorkoutID IN (?) FOR SHARE', [userId, workoutIds]);
      if (owned.length !== workoutIds.length) throw Object.assign(new Error('A selected workout is unavailable.'), { status: 400 });
    }
    await connection.execute('DELETE FROM CONTAINS WHERE ContainerID = ?', [containerId]);
    if (workoutIds.length) {
      await connection.query('INSERT INTO CONTAINS (ContainerID, WorkoutID, WorkoutOrder) VALUES ?',
        [workoutIds.map((id, index) => [containerId, id, index + 1])]);
    }
  }

  if (templateNumbers !== undefined) {
    if (templateNumbers.length) {
      // Archived templates stay usable in sessions that already reference them.
      const [allowed] = await connection.query(
        `SELECT t.TemplateNumber FROM WORKOUT_TEMPLATE t
         WHERE t.UserID = ? AND t.TemplateNumber IN (?) AND (t.ArchivedAt IS NULL OR EXISTS (
           SELECT 1 FROM USES u WHERE u.SessionOwnerUserID = t.UserID AND u.SessionNumber = ?
           AND u.TemplateOwnerUserID = t.UserID AND u.TemplateNumber = t.TemplateNumber
         )) FOR SHARE`, [userId, templateNumbers, sessionId]);
      if (allowed.length !== templateNumbers.length) throw Object.assign(new Error('A selected template is unavailable.'), { status: 400 });
    }
    await connection.execute('DELETE FROM USES WHERE SessionOwnerUserID = ? AND SessionNumber = ?', [userId, sessionId]);
    if (templateNumbers.length) {
      await connection.query('INSERT INTO USES (SessionOwnerUserID, SessionNumber, TemplateOwnerUserID, TemplateNumber, TemplateOrder) VALUES ?',
        [templateNumbers.map((number, index) => [userId, sessionId, userId, number, index + 1])]);
    }
  }
}

function isValidDate(raw) {
  if (typeof raw !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return false;
  const [y, m, d] = raw.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() + 1 === m && dt.getUTCDate() === d;
}

async function saveSession(req, res) {
  const userId = req.userId;
  const { date, name, color, startTime = null, endTime = null, periodNumber } = req.body ?? {};
  if (typeof name !== 'string' || !name.trim() || [...name.trim()].length > 120 || !isValidDate(date) || typeof color !== 'string' || !color || color.length > 32) {
    return res.status(400).json({ error: 'Enter a session name, date, and color.' });
  }
  const period = periodNumber ? Number(periodNumber) : null;
  if (period !== null && (!Number.isSafeInteger(period) || period < 1)) {
    return res.status(400).json({ error: 'Invalid training period.' });
  }
  const fields = [date, name.trim(), startTime, endTime, period ? userId : null, period];
  const editing = req.params.sessionNumber !== undefined;
  let sessionId = Number(req.params.sessionNumber);
  let containerId;
  let response;
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    if (period !== null) {
      const [pRows] = await connection.execute(
        'SELECT StartDate, EndDate FROM TRAINING_PERIOD WHERE UserID = ? AND PeriodNumber = ? FOR SHARE',
        [userId, period]
      );
      if (!pRows.length || date < pRows[0].StartDate || date > pRows[0].EndDate) {
        throw Object.assign(new Error('Session date must fall within its training period.'), { status: 400 });
      }
    }
    if (editing) {
      const [rows] = await connection.execute(
        'SELECT ContainerID, Is_Completed FROM WORKOUT_SESSION WHERE UserID = ? AND SessionNumber = ? FOR UPDATE', [userId, sessionId]);
      if (!rows.length) throw Object.assign(new Error('Session not found.'), { status: 404 });
      if (rows[0].Is_Completed && (req.body.workoutIds !== undefined || req.body.templateNumbers !== undefined)) {
        throw Object.assign(new Error('The plan for a completed session is read-only.'), { status: 409 });
      }
      containerId = rows[0].ContainerID;
      const [session] = await connection.execute(
        `UPDATE WORKOUT_SESSION SET Date = ?, Name = ?, Start_Time = ?, End_Time = ?, PeriodOwnerUserID = ?, PeriodNumber = ?
         WHERE UserID = ? AND SessionNumber = ?`, [...fields, userId, sessionId]);
      const [container] = await connection.execute('UPDATE WORKOUT_CONTAINER SET Calendar_Color = ? WHERE ContainerID = ?', [color, containerId]);
      response = { message: 'Session updated successfully', sessionUpdated: session.affectedRows, containerUpdated: container.affectedRows };
    } else {
      // Serialize session numbering for each user before allocating a container.
      await connection.execute('SELECT UserID FROM USER WHERE UserID = ? FOR UPDATE', [userId]);
      const [[next]] = await connection.execute('SELECT COALESCE(MAX(SessionNumber), 0) + 1 AS id FROM WORKOUT_SESSION WHERE UserID = ?', [userId]);
      sessionId = next.id;
      const [container] = await connection.execute('INSERT INTO WORKOUT_CONTAINER (Calendar_Color) VALUES (?)', [color]);
      containerId = container.insertId;
      await connection.execute(
        `INSERT INTO WORKOUT_SESSION (UserID, SessionNumber, ContainerID, Date, Name, Start_Time, End_Time, PeriodOwnerUserID, PeriodNumber, Is_Completed)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, FALSE)`, [userId, sessionId, containerId, ...fields]);
      response = { containerId, sessionId };
    }
    await savePlan(connection, userId, sessionId, containerId, req.body);
    await connection.commit();
    res.json(response);
  } catch (error) {
    await connection.rollback();
    if (error.status) return res.status(error.status).json({ error: error.message });
    if (['ER_CHECK_CONSTRAINT_VIOLATED', 'ER_TRUNCATED_WRONG_VALUE', 'ER_NO_REFERENCED_ROW_2'].includes(error.code)) {
      return res.status(400).json({ error: 'Check the session date, times, and training period.' });
    }
    throw error;
  } finally {
    connection.release();
  }
}

router.post('/session', requireUser, saveSession);
router.put('/session/:sessionNumber', requireUser, saveSession);

// Return both ordered selections with the session, including previously linked archived templates.
router.get('/session/:sessionNumber', requireUser, async (req, res) => {
  const [rows] = await pool.execute(
    `SELECT s.SessionNumber, s.Name, s.Date, s.Start_Time, s.End_Time, s.Is_Completed,
            s.PeriodNumber, wc.Calendar_Color,
            (SELECT JSON_ARRAYAGG(JSON_OBJECT('id', c.WorkoutID, 'position', c.WorkoutOrder))
             FROM CONTAINS c WHERE c.ContainerID = s.ContainerID) AS workouts,
            (SELECT JSON_ARRAYAGG(JSON_OBJECT('id', t.TemplateNumber, 'name', t.Name, 'position', u.TemplateOrder))
             FROM USES u JOIN WORKOUT_TEMPLATE t ON t.UserID = u.TemplateOwnerUserID AND t.TemplateNumber = u.TemplateNumber
             WHERE u.SessionOwnerUserID = s.UserID AND u.SessionNumber = s.SessionNumber) AS templates
     FROM WORKOUT_SESSION s JOIN WORKOUT_CONTAINER wc ON wc.ContainerID = s.ContainerID
     WHERE s.UserID = ? AND s.SessionNumber = ?`, [req.userId, Number(req.params.sessionNumber)]);
  if (!rows.length) return res.status(404).json({ error: 'Session not found.' });
  const { workouts, templates, ...session } = rows[0];
  const byPosition = (a, b) => a.position - b.position;
  res.json({ ...session, workoutIds: (workouts ?? []).sort(byPosition).map(w => w.id), templates: (templates ?? []).sort(byPosition) });
});

// Update session date (used by calendar drag-and-drop)
router.put('/session/:sessionNumber/setDate', requireUser, async (req, res) => {
  const sessionNumber = Number(req.params.sessionNumber);
  const date = req.body?.date;
  if (!Number.isSafeInteger(sessionNumber) || sessionNumber < 1 || !isValidDate(date)) {
    return res.status(400).json({ error: 'Enter a valid session and date.' });
  }
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.execute(
      `SELECT s.SessionNumber, p.StartDate, p.EndDate
       FROM WORKOUT_SESSION s
       LEFT JOIN TRAINING_PERIOD p
         ON p.UserID = s.PeriodOwnerUserID AND p.PeriodNumber = s.PeriodNumber
       WHERE s.UserID = ? AND s.SessionNumber = ? FOR UPDATE`,
      [req.userId, sessionNumber]
    );
    if (!rows.length) {
      await conn.rollback();
      return res.status(404).json({ error: 'Session not found.' });
    }
    if (rows[0].StartDate && (date < rows[0].StartDate || date > rows[0].EndDate)) {
      await conn.rollback();
      return res.status(400).json({ error: 'Session date must fall within its training period.' });
    }
    await conn.execute(
      'UPDATE WORKOUT_SESSION SET Date = ? WHERE UserID = ? AND SessionNumber = ?',
      [date, req.userId, sessionNumber]
    );
    await conn.commit();
    res.json({ ok: true, date });
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
});

router.delete('/session/:sessionNumber', requireUser, async (req, res) => {
  const result = await pool.execute(
    `DELETE \`WORKOUT_CONTAINER\`
    FROM \`WORKOUT_CONTAINER\`
    JOIN \`WORKOUT_SESSION\` ON \`WORKOUT_CONTAINER\`.\`ContainerID\` = \`WORKOUT_SESSION\`.\`ContainerID\`
    WHERE \`WORKOUT_SESSION\`.\`SessionNumber\` = ?
    AND \`WORKOUT_SESSION\`.\`UserID\` = ?`,
    [Number(req.params.sessionNumber), req.userId]
  );
  res.json(result);
});

// Exclude the edited period and its descendants from potential parents.
function eligibleParents(periods, id) {
  const byId = new Map(periods.map(p => [p.PeriodNumber, p]));
  return periods.filter(period => {
    const visited = new Set([id]);
    let ancestor = period;
    while (ancestor) {
      if (visited.has(ancestor.PeriodNumber)) return false;
      visited.add(ancestor.PeriodNumber);
      ancestor = byId.get(ancestor.ParentPeriodNumber);
    }
    return true;
  });
}
const periodList = 'SELECT PeriodNumber, ParentPeriodNumber, Name, StartDate, EndDate FROM TRAINING_PERIOD WHERE UserID = ? ORDER BY Name';

router.get('/period-parents', requireUser, async (req, res) => {
  const [rows] = await pool.execute(periodList, [req.userId]);
  res.json(eligibleParents(rows, Number(req.query.exclude)));
});

function periodError(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

async function withPeriodTransaction(req, res, writePeriod) {
  const userId = req.userId;
  const { name, startDate, endDate, color, parentNumber = null } = req.body ?? {};
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 120 || !color ||
      !isValidDate(startDate) || !isValidDate(endDate) || startDate > endDate) {
    return res.status(400).json({ error: 'Enter a name and valid period dates.' });
  }
  const id = Number(req.params.periodNumber);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    // Lock the owner before validating the hierarchy or allocating a period number.
    await conn.execute('SELECT UserID FROM USER WHERE UserID = ? FOR UPDATE', [userId]);
    const [periods] = await conn.execute(periodList + ' FOR UPDATE', [userId]);
    if (req.params.periodNumber !== undefined && !periods.some(p => p.PeriodNumber === id)) {
      throw periodError('Period not found.', 404);
    }
    if (parentNumber !== null && !eligibleParents(periods, id).some(p =>
      p.PeriodNumber === Number(parentNumber) && p.StartDate <= startDate && p.EndDate >= endDate)) {
      throw periodError('Choose a parent that contains these dates and is outside this period’s descendants.');
    }
    if (periods.some(p => p.ParentPeriodNumber === id && (p.StartDate < startDate || p.EndDate > endDate))) {
      throw periodError('These dates must include all child periods.');
    }
    if (req.params.periodNumber !== undefined) {
      const [outside] = await conn.execute(
        `SELECT SessionNumber FROM WORKOUT_SESSION
         WHERE PeriodOwnerUserID = ? AND PeriodNumber = ? AND (Date < ? OR Date > ?) LIMIT 1`,
        [userId, id, startDate, endDate]
      );
      if (outside.length) {
        throw periodError('These dates must include all scheduled sessions in this period.');
      }
    }
    const response = await writePeriod(conn, { name: name.trim(), startDate, endDate, color, parentNumber,
      parentOwnerId: parentNumber === null ? null : userId, userId, id });
    await conn.commit();
    res.json(response);
  } catch (err) {
    await conn.rollback();
    if (err.status) return res.status(err.status).json({ error: err.message });
    if (['ER_CHECK_CONSTRAINT_VIOLATED', 'ER_TRUNCATED_WRONG_VALUE'].includes(err.code)) {
      return res.status(400).json({ error: 'Check the period name and dates.' });
    }
    throw err;
  } finally {
    conn.release();
  }
}

// Create new training period
router.post('/period', requireUser, (req, res) => withPeriodTransaction(req, res, async (conn, period) => {
  const [result] = await conn.execute(
      `INSERT INTO \`TRAINING_PERIOD\`(
        \`UserID\`,
        \`PeriodNumber\`,
        \`StartDate\`,
        \`EndDate\`,
        \`Calendar_Color\`,
        \`ParentPeriodOwnerUserID\`,
        \`ParentPeriodNumber\`,
        \`Name\`
      )
      SELECT ?, COALESCE(MAX(\`PeriodNumber\`), 0) + 1, ?, ?, ?, ?, ?, ?
      FROM \`TRAINING_PERIOD\`
      WHERE \`UserID\` = ?`,
    [period.userId, period.startDate, period.endDate, period.color, period.parentOwnerId, period.parentNumber, period.name, period.userId]
  );
  return result;
}));

// Get all training periods in range
router.get('/periods', requireUser, async (req, res) => {
  const [rows] = await pool.execute(
    `SELECT
      \`PeriodNumber\`,
      \`StartDate\`,
      \`EndDate\`,
      \`Calendar_Color\`,
      \`ParentPeriodNumber\`,
      \`Name\`
      FROM \`TRAINING_PERIOD\`
      WHERE \`UserID\` = ? AND \`EndDate\` >= ? AND \`StartDate\` < ?`,
    [req.userId, req.query.from ?? '', req.query.to ?? '']
  );
  res.json(rows);
});

// Finds a period by PeriodNumber
router.get('/period/:periodNumber', requireUser, async (req, res) => {
  const [rows] = await pool.execute(
    `SELECT
      \`PeriodNumber\`,
      \`StartDate\`,
      \`EndDate\`,
      \`Calendar_Color\`,
      \`ParentPeriodNumber\`,
      \`Name\`
     FROM \`TRAINING_PERIOD\`
     WHERE \`UserID\` = ?
       AND \`PeriodNumber\` = ?`,
    [req.userId, Number(req.params.periodNumber)]
  );
  res.json(rows[0]);
});

// Update a period
router.put('/period/:periodNumber', requireUser, (req, res) => withPeriodTransaction(req, res, async (conn, period) => {
  await conn.execute(
      `UPDATE \`TRAINING_PERIOD\`
      SET
        \`StartDate\` = ?,
        \`EndDate\` = ?,
        \`Calendar_Color\` = ?,
        \`ParentPeriodNumber\` = ?,
        \`ParentPeriodOwnerUserID\` = ?,
        \`Name\` = ?
      WHERE \`UserID\` = ?
        AND \`PeriodNumber\` = ?`,
    [period.startDate, period.endDate, period.color, period.parentNumber, period.parentOwnerId, period.name, period.userId, period.id]
  );
  return { PeriodNumber: period.id };
}));

// Get all periods overlapping a date
router.get('/periods/:date', requireUser, async (req, res) => {
  const [rows] = await pool.execute(
    `SELECT
      p.\`PeriodNumber\`,
      p.\`StartDate\`,
      p.\`EndDate\`,
      p.\`Calendar_Color\`,
      p.\`Name\`
    FROM \`TRAINING_PERIOD\` AS p
    WHERE p.\`UserID\` = ?
      AND p.\`StartDate\` <= ?
      AND p.\`EndDate\` >= ?`,
    [req.userId, req.params.date, req.params.date]
  );
  res.json(rows);
});

router.delete('/period/:periodNumber', requireUser, async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const periodNumber = Number(req.params.periodNumber);
    const userId = req.userId;
    await conn.beginTransaction();
    await conn.execute('SELECT UserID FROM USER WHERE UserID = ? FOR UPDATE', [userId]);

    await conn.execute(
      `UPDATE WORKOUT_SESSION
       SET PeriodOwnerUserID = NULL,
           PeriodNumber = NULL
       WHERE PeriodOwnerUserID = ?
         AND PeriodNumber = ?`,
      [userId, periodNumber]
    );

    await conn.execute(
      `UPDATE TRAINING_PERIOD
       SET ParentPeriodOwnerUserID = NULL,
           ParentPeriodNumber = NULL
       WHERE ParentPeriodOwnerUserID = ?
         AND ParentPeriodNumber = ?`,
      [userId, periodNumber]
    );

    const [rows] = await conn.execute(
      `DELETE FROM TRAINING_PERIOD
       WHERE UserID = ?
         AND PeriodNumber = ?`,
      [userId, periodNumber]
    );

    await conn.commit();
    res.json(rows);
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
});

export default router;
