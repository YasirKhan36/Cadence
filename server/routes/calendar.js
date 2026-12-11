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
         w.\`WorkoutID\`,
         s.\`Name\`,
         s.\`Date\`,
         s.\`Start_Time\`,
         s.\`End_Time\`,
         s.\`Is_Completed\`,
         s.\`PeriodNumber\`,
         wc.\`Calendar_Color\`
     FROM \`WORKOUT_SESSION\` AS s
     NATURAL JOIN \`WORKOUT_CONTAINER\` AS wc
     LEFT JOIN \`CONTAINS\` AS c ON c.\`ContainerID\` = s.\`ContainerID\`
     LEFT JOIN \`WORKOUT\` AS w ON w.\`WorkoutID\` = c.\`WorkoutID\`
     WHERE s.\`UserID\` = ?
       AND s.\`Date\` >= ?
       AND s.\`Date\` < ?
     ORDER BY s.\`Date\`, s.\`Start_Time\` IS NULL, s.\`Start_Time\``,
    [req.userId, req.query.from ?? '', req.query.to ?? '']
  );
  res.json(rows);
});

// Create new session
router.post('/session', requireUser, async (req, res) => {
  let periodNum = req.body.periodNumber
  let ownerID = req.userId
  if (req.body.periodNumber == null || req.body.periodNumber == "")
  {
    periodNum = null
    ownerID = null
  }
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    // Insert workout container
    const [containerResult] = await connection.execute(
      `INSERT INTO \`WORKOUT_CONTAINER\` (\`Calendar_Color\`)
      VALUES (?)`,
      [req.body.color]
    );

    const containerId = containerResult.insertId;

    // Insert workout session
    const [sessionResult] = await connection.execute(
      `INSERT INTO \`WORKOUT_SESSION\`
      (\`UserID\`, \`SessionNumber\`, \`ContainerID\`, \`Date\`, \`Name\`,
        \`Start_Time\`, \`End_Time\`, \`Is_Completed\`,
        \`PeriodOwnerUserID\`, \`PeriodNumber\`)
      SELECT ?, COALESCE(MAX(\`SessionNumber\`), 0) + 1,
              ?, ?, ?, ?, ?, FALSE, ?, ?
      FROM \`WORKOUT_SESSION\`
      WHERE \`UserID\` = ?`,
      [req.userId, containerId, req.body.date, req.body.name, req.body.startTime, req.body.endTime, ownerID, periodNum, req.userId]
    );

    await connection.commit();

    res.json({
      containerId,
      sessionId: sessionResult.insertId
    });

  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }

});

// Finds a session by SessionNumber
router.get('/session/:sessionNumber', requireUser, async (req, res) => {
  const [rows] = await pool.execute(
    `SELECT
         s.\`SessionNumber\`,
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
       AND s.\`SessionNumber\` = ?`,
    [req.userId, Number(req.params.sessionNumber)]
  );
  res.json(rows[0]);
});

// Update training session
router.put('/session/:sessionNumber', requireUser, async (req, res) => {
  let periodNum = req.body.periodNumber
  let ownerID = req.userId
  if (req.body.periodNumber == null || req.body.periodNumber == "")
  {
    periodNum = null
    ownerID = null
  }
  const connection = await pool.getConnection();

    try {
      await connection.beginTransaction();

      const result = await connection.execute(
        `UPDATE \`WORKOUT_SESSION\`
        SET \`Date\` = ?,
          \`Name\` = ?,
          \`Start_Time\` = ?,
          \`End_Time\` = ?, 
          \`PeriodNumber\` = ?,
          \`PeriodOwnerUserID\` = ?
        WHERE \`UserID\` = ?
          AND \`SessionNumber\` = ?`,
        [req.body.date, req.body.name, req.body.startTime, req.body.endTime, periodNum, ownerID, req.userId, Number(req.params.sessionNumber)]
      );

      const result2 = await connection.execute(
        `UPDATE \`WORKOUT_CONTAINER\` AS wc
        JOIN \`WORKOUT_SESSION\` AS ws
          ON wc.\`ContainerID\` = ws.\`ContainerID\`
        SET wc.\`Calendar_Color\` = ?
        WHERE ws.\`UserID\` = ?
          AND ws.\`SessionNumber\` = ?`,
        [req.body.color, req.userId, Number(req.params.sessionNumber)]
      );

      await connection.commit();

      res.status(200).json({
      message: "Session updated successfully",
      sessionUpdated: result[0].affectedRows,
      containerUpdated: result2[0].affectedRows
      });

    } catch (error) {
      await connection.rollback();
      res.status(500).json({
        message: "Failed to update session",
        error: error.message
      });
    } finally {
      connection.release();
    }

});

// Update session date
router.put('/session/:sessionNumber/setDate', requireUser, async (req, res) => {
  const result = await pool.execute(
    `UPDATE \`WORKOUT_SESSION\`
    SET \`Date\` = ?
    WHERE \`UserID\` = ?
      AND \`SessionNumber\` = ?`,
    [req.body.date, req.userId, Number(req.params.sessionNumber)]
  );
  res.json(result);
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

// Create new training period
router.post('/period', requireUser, async (req, res) => {
  if (req.body.parentNumber == null)
  {
    const result = await pool.execute(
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
      [req.userId, req.body.startDate, req.body.endDate, req.body.color, null, null, req.body.name, req.userId]
    );
    res.json(result);
  }
  else
  {
    const result = await pool.execute(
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
      [req.userId, req.body.startDate, req.body.endDate, req.body.color, req.userId, req.body.parentNumber, req.body.name, req.userId]
    );
    res.json(result);
  }
});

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
      WHERE \`UserID\` = ? AND \`StartDate\` >= ? AND \`EndDate\` <= ?`,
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
router.put('/period/:periodNumber', requireUser, async (req, res) => {
  if (req.body.parentNumber == null)
  {
    const [rows] = await pool.execute(
      `UPDATE \`TRAINING_PERIOD\`
      SET 
        \`StartDate\` = ?,
        \`EndDate\` = ?,
        \`Calendar_Color\` = ?,
        \`ParentPeriodNumber\` = NULL,
        \`ParentPeriodOwnerUserID\` = NULL,
        \`Name\` = ?
      WHERE \`UserID\` = ?
        AND \`PeriodNumber\` = ?`,
      [req.body.startDate, req.body.endDate, req.body.color, req.body.name, req.userId, Number(req.params.periodNumber)]
    );
    res.json(rows[0]);
  }
  else
  {
    const [rows] = await pool.execute(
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
      [req.body.startDate, req.body.endDate, req.body.color, req.body.parentPeriod, req.userId, req.body.name, req.userId, Number(req.params.periodNumber)]
    );
    res.json(rows[0]);
  }
});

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
  try {
    const periodNumber = Number(req.params.periodNumber);
    const userId = req.userId;

    await pool.execute(
      `UPDATE WORKOUT_SESSION
       SET PeriodOwnerUserID = NULL,
           PeriodNumber = NULL
       WHERE PeriodOwnerUserID = ?
         AND PeriodNumber = ?`,
      [userId, periodNumber]
    );

    await pool.execute(
      `UPDATE TRAINING_PERIOD
       SET ParentPeriodOwnerUserID = NULL,
           ParentPeriodNumber = NULL
       WHERE ParentPeriodOwnerUserID = ?
         AND ParentPeriodNumber = ?`,
      [userId, periodNumber]
    );

    const [rows] = await pool.execute(
      `DELETE FROM TRAINING_PERIOD
       WHERE UserID = ?
         AND PeriodNumber = ?`,
      [userId, periodNumber]
    );

    res.json(rows);

  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to delete training period' });
  }
});

export default router;
