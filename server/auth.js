import pool from './db/connection.js';

// Put this in front of any route that needs a signed-in user.
// The user comes from the session cookie, never from the request body.
export function requireUser(req, res, next) {
  if (!req.session.userId) {
    return res.status(401).json({ error: 'Please sign in' });
  }
  req.userId = req.session.userId;
  next();
}

// 5.1 Verify admin access from the ADMIN table using the signed-in session user.
export async function requireAdmin(req, res, next) {
  if (!req.session.userId) {
    return res.status(401).json({ error: 'Please sign in' });
  }
  const [rows] = await pool.execute(
    'SELECT `UserID` FROM `ADMIN` WHERE `UserID` = ?',
    [req.session.userId]
  );
  if (rows.length === 0) {
    return res.status(403).json({ error: 'Admin access required' });
  }
  req.userId = req.session.userId;
  next();
}
