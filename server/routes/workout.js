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
    `SELECT t.TemplateNumber, t.ContainerID, t.Name,
            (SELECT JSON_ARRAYAGG(JSON_OBJECT('id', c.WorkoutID, 'position', c.WorkoutOrder))
             FROM CONTAINS c WHERE c.ContainerID = t.ContainerID) AS items
     FROM WORKOUT_TEMPLATE t WHERE t.UserID = ? AND t.ArchivedAt IS NULL ORDER BY t.Name, t.TemplateNumber`,
    [req.userId]
  );
  res.json(rows.map(({ items, ...template }) => ({
    ...template, workoutIds: (items ?? []).sort((a, b) => a.position - b.position).map(item => item.id)
  })));
});

// Save the container and its ordered membership together. Sessions reference the same template.
async function saveTemplate(req, res) {
  const { name, workoutIds } = req.body ?? {};
  if (typeof name !== 'string' || !name.trim() || [...name.trim()].length > 120 ||
      !Array.isArray(workoutIds) || workoutIds.some(id => !Number.isSafeInteger(id) || id < 1) ||
      new Set(workoutIds).size !== workoutIds.length) {
    return res.status(400).json({ error: 'Enter a template name and choose each workout at most once.' });
  }
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.execute('SELECT UserID FROM USER WHERE UserID = ? FOR UPDATE', [req.userId]);
    if (workoutIds.length) {
      const [owned] = await conn.query('SELECT WorkoutID FROM WORKOUT WHERE UserID = ? AND WorkoutID IN (?) FOR SHARE', [req.userId, workoutIds]);
      if (owned.length !== workoutIds.length) {
        await conn.rollback();
        return res.status(400).json({ error: 'A selected workout is unavailable.' });
      }
    }
    let number = Number(req.params.number);
    let container;
    if (req.params.number !== undefined) {
      const [rows] = await conn.execute('SELECT ContainerID FROM WORKOUT_TEMPLATE WHERE UserID = ? AND TemplateNumber = ? AND ArchivedAt IS NULL FOR UPDATE', [req.userId, number]);
      if (!rows.length) {
        await conn.rollback();
        return res.status(404).json({ error: 'Template unavailable.' });
      }
      if (workoutIds.length === 0) {
        const [completed] = await conn.execute(
          `SELECT s.SessionNumber
           FROM USES u
           JOIN WORKOUT_SESSION s
             ON s.UserID = u.SessionOwnerUserID AND s.SessionNumber = u.SessionNumber
           WHERE u.TemplateOwnerUserID = ? AND u.TemplateNumber = ? AND s.Is_Completed = TRUE
             AND NOT EXISTS (SELECT 1 FROM CONTAINS c WHERE c.ContainerID = s.ContainerID)
             AND NOT EXISTS (
               SELECT 1 FROM USES u2
               JOIN WORKOUT_TEMPLATE t2 ON t2.UserID = u2.TemplateOwnerUserID AND t2.TemplateNumber = u2.TemplateNumber
               JOIN CONTAINS c2 ON c2.ContainerID = t2.ContainerID
               WHERE u2.SessionOwnerUserID = s.UserID AND u2.SessionNumber = s.SessionNumber
                 AND u2.TemplateNumber <> ?
             )
           LIMIT 1`,
          [req.userId, number, number]
        );
        if (completed.length) {
          await conn.rollback();
          return res.status(409).json({ error: 'Cannot remove all workouts from a template used by a completed session.' });
        }
      }
      container = rows[0].ContainerID;
      await conn.execute('UPDATE WORKOUT_TEMPLATE SET Name = ? WHERE UserID = ? AND TemplateNumber = ?', [name.trim(), req.userId, number]);
      await conn.execute('DELETE FROM CONTAINS WHERE ContainerID = ?', [container]);
    } else {
      const [[next]] = await conn.execute('SELECT COALESCE(MAX(TemplateNumber),0)+1 AS number FROM WORKOUT_TEMPLATE WHERE UserID = ?', [req.userId]);
      number = next.number;
      const [result] = await conn.execute('INSERT INTO WORKOUT_CONTAINER (Calendar_Color) VALUES (?)', ['#2900be']);
      container = result.insertId;
      await conn.execute('INSERT INTO WORKOUT_TEMPLATE (UserID,TemplateNumber,ContainerID,Name) VALUES (?,?,?,?)', [req.userId, number, container, name.trim()]);
    }
    if (workoutIds.length) {
      await conn.query('INSERT INTO CONTAINS (ContainerID, WorkoutID, WorkoutOrder) VALUES ?', [workoutIds.map((id, index) => [container, id, index+1])]);
    }
    await conn.commit();
    res.status(req.params.number ? 200 : 201).json({ TemplateNumber: number });
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}
router.post('/templates', requireUser, saveTemplate);
router.put('/templates/:number', requireUser, saveTemplate);
router.delete('/templates/:number', requireUser, async (req, res) => {
  const [result] = await pool.execute('UPDATE WORKOUT_TEMPLATE SET ArchivedAt = CURRENT_TIMESTAMP WHERE UserID = ? AND TemplateNumber = ? AND ArchivedAt IS NULL', [req.userId, Number(req.params.number)]);
  if (!result.affectedRows) return res.status(404).json({ error: 'Template unavailable.' });
  res.json({ archived: true });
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
