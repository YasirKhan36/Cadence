import express from 'express';
import session from 'express-session';
import accountRoutes from './routes/account.js';
import socialRoutes from './routes/social.js';
import workoutRoutes from './routes/workout.js';
import calendarRoutes from './routes/calendar.js';

const app = express();
const port = Number(process.env.PORT ?? 3001);

app.use(express.json());
app.use(session({
  secret: process.env.SESSION_SECRET ?? 'cadence-dev-secret',
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax' },
}));

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

// route files get plugged in here
app.use('/api', accountRoutes);
app.use('/api', socialRoutes);
app.use('/api', workoutRoutes);
app.use('/api', calendarRoutes);

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Something went wrong' });
});

app.listen(port, '127.0.0.1', () => {
  console.log(`Cadence API listening on http://127.0.0.1:${port}`);
});
