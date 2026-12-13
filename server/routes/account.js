import express from 'express';
import bcrypt from 'bcryptjs';
import pool from '../db/connection.js';
import { requireUser, requireAdmin } from '../auth.js';

const router = express.Router();

// Check that birthDate is a real YYYY-MM-DD calendar date and not in the future.
function validateBirthDate(raw) {
  if (typeof raw !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return 'Enter a valid birth date (YYYY-MM-DD)';
  }
  const [year, month, day] = raw.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day)); // UTC avoids local timezone drift when checking calendar rollover.
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() + 1 !== month ||
    parsed.getUTCDate() !== day // Rejects impossible dates like 2026-02-31 that JS rolls into March.
  ) {
    return 'Enter a valid calendar date';
  }
  if (year < 1900) {
    return 'Birth date must be in 1900 or later';
  }
  const today = new Date().toLocaleDateString('en-CA'); // en-CA formats as YYYY-MM-DD in local time.
  if (raw > today) {
    return 'Birth date cannot be in the future';
  }
  return null;
}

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
  const birthDateError = validateBirthDate(birthDate);
  if (birthDateError) {
    return res.status(400).json({ error: birthDateError });
  }

  // Password hashing adapted from bcryptjs docs: https://github.com/dcodeIO/bcrypt.js#usage---async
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

  // Session login/logout pattern adapted from express-session docs: https://expressjs.com/en/resources/middleware/session.html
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
    u.\`UserID\`,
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
  const birthDateError = validateBirthDate(birthDate);
  if (birthDateError) {
    return res.status(400).json({ error: birthDateError });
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
         s.\`Name\`,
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

// 5.4 / 5.5 Combine MANAGES_POST and MANAGES_COMMENT into one admin moderation log.
// Soft-deleted items return '[removed]' so removed text is never exposed.
router.get('/admin/moderation-log', requireAdmin, async (req, res) => {
  const [rows] = await pool.execute(
    `SELECT
         'post' AS \`Kind\`,
         mp.\`AdminUserID\`,
         admin_u.\`Username\` AS \`AdminUsername\`,
         mp.\`PostOwnerUserID\` AS \`OwnerUserID\`,
         owner_u.\`Username\` AS \`OwnerUsername\`,
         mp.\`PostNumber\` AS \`ItemNumber\`,
         CASE WHEN p.\`DeletedAt\` IS NULL THEN 'Edited' ELSE 'Removed' END AS \`Status\`,
         CASE WHEN p.\`DeletedAt\` IS NULL THEN p.\`Body\` ELSE '[removed]' END AS \`Body\`,
         COALESCE(p.\`DeletedAt\`, p.\`CreatedAt\`) AS \`ActivityAt\`
     FROM \`MANAGES_POST\` AS mp
     JOIN \`USER\` AS admin_u ON admin_u.\`UserID\` = mp.\`AdminUserID\`
     JOIN \`SOCIAL_POST\` AS p
         ON p.\`UserID\` = mp.\`PostOwnerUserID\`
        AND p.\`PostNumber\` = mp.\`PostNumber\`
     JOIN \`USER\` AS owner_u ON owner_u.\`UserID\` = p.\`UserID\`

     UNION ALL

     SELECT
         'comment' AS \`Kind\`,
         mc.\`AdminUserID\`,
         admin_u.\`Username\` AS \`AdminUsername\`,
         mc.\`CommentOwnerUserID\` AS \`OwnerUserID\`,
         owner_u.\`Username\` AS \`OwnerUsername\`,
         mc.\`CommentNumber\` AS \`ItemNumber\`,
         CASE WHEN c.\`DeletedAt\` IS NULL THEN 'Edited' ELSE 'Removed' END AS \`Status\`,
         CASE WHEN c.\`DeletedAt\` IS NULL THEN c.\`Body\` ELSE '[removed]' END AS \`Body\`,
         COALESCE(c.\`DeletedAt\`, c.\`CreatedAt\`) AS \`ActivityAt\`
     FROM \`MANAGES_COMMENT\` AS mc
     JOIN \`USER\` AS admin_u ON admin_u.\`UserID\` = mc.\`AdminUserID\`
     JOIN \`COMMENT\` AS c
         ON c.\`UserID\` = mc.\`CommentOwnerUserID\`
        AND c.\`CommentNumber\` = mc.\`CommentNumber\`
     JOIN \`USER\` AS owner_u ON owner_u.\`UserID\` = c.\`UserID\`

     ORDER BY \`ActivityAt\` DESC, \`Kind\`, \`OwnerUserID\`, \`ItemNumber\``
  );
  res.json(rows);
});

export default router;
