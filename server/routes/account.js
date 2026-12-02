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
  res.json({ userId: user.UserID, username: user.Username, isAdmin: Boolean(user.isAdmin) });
});

export default router;
