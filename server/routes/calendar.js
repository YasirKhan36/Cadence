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
         w.\`Name\`,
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

// Add 4.2 to 4.6 here. Copy the route above: requireUser, req.userId, pool.execute with ?.

export default router;
