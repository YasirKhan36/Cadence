import express from 'express';
import pool from '../db/connection.js';
import { requireUser } from '../auth.js';

const router = express.Router();

// 3.1 Browse exercises. The catalogue is shared, so every signed-in user sees all of it.
router.get('/exercises', requireUser, async (req, res) => {
  const [rows] = await pool.execute(
    `SELECT \`ExerciseID\`, \`Name\`, \`Description\`
     FROM \`EXERCISE\`
     ORDER BY \`Name\``
  );
  res.json(rows);
});

// 3.4 List own templates that are not archived.
router.get('/templates', requireUser, async (req, res) => {
  const [rows] = await pool.execute(
    `SELECT \`TemplateNumber\`, \`ContainerID\`, \`Name\`
     FROM \`WORKOUT_TEMPLATE\`
     WHERE \`UserID\` = ?
       AND \`ArchivedAt\` IS NULL
     ORDER BY \`Name\``,
    [req.userId]
  );
  res.json(rows);
});

// Add the rest of 3.2 to 3.6 here. Copy the routes above: requireUser, req.userId, pool.execute with ?.

export default router;
