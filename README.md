# Cadence

React + Vite front end, Express API, MySQL.

## Run it

```
npm install
npm run db:reset # rebuilds the cadence DB from schema.sql + seed.sql + procedures.sql
npm start        # API on :3001, restarts on save
npm run dev      # app on :5173
```

Open http://localhost:5173. Logins: `maya_k`, `devlifts`, `sam_admin` (admin), password `cadence123` for all.

DB settings default to root with no password. Override with `DB_USER`, `DB_PASSWORD`, etc. if yours differ.

## Adding routes

- Each tab already has a routes file, plugged into `server/index.js`. Add your routes to yours:
  - Calendar: `server/routes/calendar.js` (has 4.1, `GET /api/sessions?from=&to=`)
  - Workout: `server/routes/workout.js` (has 3.1 `GET /api/exercises`, 3.4 `GET /api/templates`)
  - Social: `server/routes/social.js`, Account: `server/routes/account.js`
- Add `requireUser` to any route that needs login, and use `req.userId` for the user. Never take a user ID from the request body.
- Run SQL with `pool.execute(sql, [values])` and `?` placeholders.
- New routes file? Add one line in `server/index.js`: `app.use('/api', yourRoutes);`
- From React: `fetch('/api/...')`. The login cookie is sent automatically.

## Merging main into your branch

`package.json` / `package-lock.json` may conflict. Keep both sides' dependencies in `package.json`, take either lockfile, then run `npm install` and commit.
