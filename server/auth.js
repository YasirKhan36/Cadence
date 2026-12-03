// Put this in front of any route that needs a signed-in user.
// The user comes from the session cookie, never from the request body.
export function requireUser(req, res, next) {
  if (!req.session.userId) {
    return res.status(401).json({ error: 'Please sign in' });
  }
  req.userId = req.session.userId;
  next();
}
