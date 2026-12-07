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

router.post('/session', requireUser, async (req, res) => {
  if (req.body.periodNumber == null)
  {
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
                ?, ?, ?, ?, ?, FALSE, NULL, NULL
        FROM \`WORKOUT_SESSION\`
        WHERE \`UserID\` = ?`,
        [
          req.userId,
          containerId,
          req.body.date,
          req.body.name,
          req.body.startTime,
          req.body.endTime,
          req.userId
        ]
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
  }
  else
  {
    const [rows] = await pool.execute(
      `INSERT INTO \`WORKOUT_CONTAINER\` (\`Calendar_Color\`) VALUES (?);

      INSERT INTO \`WORKOUT_SESSION\` (\`UserID\`, \`SessionNumber\`, \`ContainerID\`, \`Date\`, \`Name\`, \`Start_Time\`, \`End_Time\`, \`Is_Completed\`, \`PeriodOwnerUserID\`, \`PeriodNumber\`)
      SELECT ?, COALESCE(MAX(\`SessionNumber\`), 0) + 1, LAST_INSERT_ID(), ?, ?, ?, ?, FALSE, ?, ?
      FROM \`WORKOUT_SESSION\`
      WHERE \`UserID\` = ?`,
      [req.body.color, req.userId, req.body.date, req.body.name, req.body.startTime, req.body.endTime, req.userId, req.body.periodNumber, req.userId]
    );
    res.json(rows);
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
         wc.\`Calendar_Color\`
     FROM \`WORKOUT_SESSION\` AS s
     NATURAL JOIN \`WORKOUT_CONTAINER\` AS wc
     WHERE s.\`UserID\` = ?
       AND s.\`SessionNumber\` = ?`,
    [req.userId, Number(req.params.sessionNumber)]
  );
  res.json(rows[0]);
});

// 4.3 
router.put('/session/:sessionNumber', requireUser, async (req, res) => {
  const connection = await pool.getConnection();

    try {
      await connection.beginTransaction();

      const result = await connection.execute(
        `UPDATE \`WORKOUT_SESSION\`
        SET \`Date\` = ?,
          \`Name\` = ?,
          \`Start_Time\` = ?,
          \`End_Time\` = ?
        WHERE \`UserID\` = ?
          AND \`SessionNumber\` = ?`,
        [req.body.date, req.body.name, req.body.startTime, req.body.endTime, req.userId, Number(req.params.sessionNumber)]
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

router.post('/period', requireUser, async (req, res) => {
  const result = await pool.execute(
    `INSERT INTO \`TRAINING_PERIOD\` (\`UserID\`,
      \`PeriodNumber\`,
      \`StartDate\`,
      \`EndDate\`,
      \`Calendar_Color\`,
      \`ParentPeriodOwnerUserID\`,
      \`ParentPeriodNumber\`,
      \`Name\`)
    VALUES (?, COALESCE(MAX(\`PeriodNumber\`), 0) + 1, ?, ?, ?, ?, ?, ?)`,
    [req.userId, req.body.startDate, req.body.endDate, req.body.color, req.userId, req.body.parentNumber, req.body.name]
  );
  res.json(result);
});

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
export default router;
