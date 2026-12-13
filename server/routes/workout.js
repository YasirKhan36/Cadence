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

// A workout belongs to one user and configures one catalog exercise.
// Fetch its sets in order so a saved strength workout opens exactly as planned.
router.get('/workouts', requireUser, async (req, res) => {
  const [rows] = await pool.execute(
    `SELECT w.WorkoutID AS id, w.Name AS name, w.Description AS description,
            e.ExerciseID AS exerciseId, e.Name AS exerciseName,
            IF(c.WorkoutID IS NULL, 'strength', 'cardio') AS kind,
            c.Type AS cardioType, c.TargetDuration AS duration,
            p.SetNumber AS setNumber, p.TargetReps AS reps, p.TargetWeight AS weight
     FROM WORKOUT w
     LEFT JOIN CARDIO_WORKOUT c ON c.WorkoutID = w.WorkoutID
     LEFT JOIN STRENGTH_WORKOUT s ON s.WorkoutID = w.WorkoutID
     JOIN EXERCISE e ON e.ExerciseID = COALESCE(c.ExerciseID, s.ExerciseID)
     LEFT JOIN PLANNED_SET p ON p.WorkoutID = s.WorkoutID
     WHERE w.UserID = ?
     ORDER BY w.Name, w.WorkoutID, p.SetNumber`, [req.userId]
  );
  const workouts = new Map();
  for (const { setNumber, reps, weight, ...workout } of rows) {
    if (!workouts.has(workout.id)) workouts.set(workout.id, { ...workout, sets: [] });
    if (setNumber !== null) workouts.get(workout.id).sets.push({ reps, weight });
  }
  res.json([...workouts.values()]);
});

function validDecimal(value) {
  return (typeof value === 'string' || typeof value === 'number')
    && /^\d{1,7}(\.\d{1,2})?$/.test(String(value));
}

function workoutError(body) {
  if (!Number.isInteger(body.exerciseId) || body.exerciseId < 1) return 'Choose an exercise.';
  if (typeof body.name !== 'string' || !body.name.trim() || [...body.name.trim()].length > 120) {
    return 'Enter a workout name of up to 120 characters.';
  }
  if (typeof body.description !== 'string' || Buffer.byteLength(body.description) > 65535) {
    return 'Enter a shorter description.';
  }
  if (body.kind === 'cardio') {
    if (typeof body.cardioType !== 'string' || !body.cardioType.trim() || [...body.cardioType.trim()].length > 60) {
      return 'Enter a cardio activity of up to 60 characters.';
    }
    if (!validDecimal(body.duration) || Number(body.duration) <= 0) return 'Enter a positive duration in minutes (up to two decimal places).';
  } else if (body.kind === 'strength') {
    if (!Array.isArray(body.sets) || !body.sets.length) return 'Add at least one planned set.';
    if (body.sets.some(set => !Number.isInteger(set?.reps) || set.reps < 1 || set.reps > 2147483647 || !validDecimal(set.weight))) {
      return 'Each set needs a positive whole rep count and a nonnegative weight (up to two decimal places).';
    }
  } else {
    return 'Choose cardio or strength.';
  }
  return null;
}

async function saveWorkout(req, res) {
  const body = req.body ?? {};
  const error = workoutError(body);
  if (error) return res.status(400).json({ error });
  const editing = req.params.id !== undefined;
  let id = Number(req.params.id);
  if (editing && (!Number.isSafeInteger(id) || id < 1)) return res.status(400).json({ error: 'Invalid workout ID.' });

  // Keep the definition, its training targets, and the ordered sets in one transaction.
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    if (editing) {
      const [owned] = await conn.execute(
        `SELECT COALESCE(c.ExerciseID, s.ExerciseID) AS exerciseId,
                IF(c.WorkoutID IS NULL, 'strength', 'cardio') AS kind
         FROM WORKOUT w
         LEFT JOIN CARDIO_WORKOUT c ON c.WorkoutID = w.WorkoutID
         LEFT JOIN STRENGTH_WORKOUT s ON s.WorkoutID = w.WorkoutID
         WHERE w.UserID = ? AND w.WorkoutID = ? FOR UPDATE`,
        [req.userId, id]
      );
      if (!owned.length) {
        await conn.rollback();
        return res.status(404).json({ error: 'Workout not found.' });
      }
      if (owned[0].kind !== body.kind || owned[0].exerciseId !== body.exerciseId) {
        await conn.rollback();
        return res.status(400).json({ error: 'Create a new workout to change its exercise or training type.' });
      }
      await conn.execute('UPDATE WORKOUT SET Name = ?, Description = ? WHERE WorkoutID = ?', [body.name.trim(), body.description, id]);
    } else {
      const [result] = await conn.execute(
        'INSERT INTO WORKOUT (UserID, Name, Description) VALUES (?, ?, ?)',
        [req.userId, body.name.trim(), body.description]
      );
      id = result.insertId;
    }

    if (body.kind === 'cardio') {
      if (editing) {
        await conn.execute('UPDATE CARDIO_WORKOUT SET Type = ?, TargetDuration = ? WHERE WorkoutID = ?', [body.cardioType.trim(), body.duration, id]);
      } else {
        await conn.execute('INSERT INTO CARDIO_WORKOUT (WorkoutID, ExerciseID, Type, TargetDuration) VALUES (?, ?, ?, ?)', [id, body.exerciseId, body.cardioType.trim(), body.duration]);
      }
    } else {
      if (editing) {
        await conn.execute('DELETE FROM PLANNED_SET WHERE WorkoutID = ?', [id]);
      } else {
        await conn.execute('INSERT INTO STRENGTH_WORKOUT (WorkoutID, ExerciseID) VALUES (?, ?)', [id, body.exerciseId]);
      }
      const sets = body.sets.map((set, index) => [id, index + 1, set.reps, Number(set.weight)]);
      await conn.query('INSERT INTO PLANNED_SET (WorkoutID, SetNumber, TargetReps, TargetWeight) VALUES ?', [sets]);
    }
    await conn.commit();
    res.status(editing ? 200 : 201).json({ id });
  } catch (err) {
    await conn.rollback();
    if (err.code === 'ER_NO_REFERENCED_ROW_2') return res.status(400).json({ error: 'Exercise no longer available.' });
    throw err;
  } finally {
    conn.release();
  }
}

router.post('/workouts', requireUser, saveWorkout);
router.put('/workouts/:id', requireUser, saveWorkout);

export default router;
