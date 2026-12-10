# Sweety Glucose Tracker

Sweety is a personal blood glucose log. Each account can save up to four readings per day and view daily, month-to-date, and previous-month reports. The app uses React, Express, and PostgreSQL.

## Setup

Install Node.js 22.12 or newer and PostgreSQL. Create a database called `sweety` with pgAdmin or with `createdb -U postgres sweety`.

Copy [server/.env.example](server/.env.example) to `server/.env` and replace `DATABASE_URL` with your PostgreSQL connection string. Run these commands from the project root.

```sh
cd server
npm ci
npm run db:setup
npm run db:seed
npm run dev
```

In a second terminal, from the project root, run the frontend.

```sh
cd client
npm ci
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). Sign up with your own account or use the demo login `demo@example.test` with password `sweety-demo`. The seed creates synthetic readings for the current day, current month, and previous month. You can run it again without duplicating readings.

The Vite dev server proxies API calls to port 3000 by default. If you change the server's `PORT`, set `PORT` to the same value in the terminal running Vite.

To run from one terminal after setup, run `npm run build` in `client/` and `npm start` in `server/`. Express serves the built UI and API together at [http://localhost:3000](http://localhost:3000). Use `NODE_ENV=production` behind HTTPS to enable secure session cookies.

## Demo screenshots

| Daily report | Previous-month report |
| --- | --- |
| ![Daily report with three synthetic readings and the add-reading form](docs/screenshots/daily.png) | ![Previous-month report with the minimum, maximum, average and reading count](docs/screenshots/previous-month.png) |

## API

| Method | Endpoint | Purpose |
| --- | --- | --- |
| POST | `/api/auth/signup` | Register with `name`, `email` and `password`. |
| POST | `/api/auth/login` | Log in with `email` and `password` and receive a session cookie. |
| GET | `/api/auth/me` | Read the current session's user. |
| POST | `/api/auth/logout` | End the current session. |
| GET | `/api/readings` | List your readings. Filter by one day with `?date=YYYY-MM-DD`. |
| POST | `/api/readings` | Add a reading using `date`, `slot` and `value`. |
| PUT | `/api/readings/:id` | Update one of your readings using the same fields. |
| DELETE | `/api/readings/:id` | Delete one of your readings. |
| GET | `/api/reports` | Get all three report periods for `?date=YYYY-MM-DD`. If omitted, the date defaults to today. |

Dates use `YYYY-MM-DD`. Slots 1–4 are morning fasting, after breakfast, after lunch, and after dinner. Send glucose values in mg/dL as whole numbers between 40 and 600.

## Tests

Run `npm test` from `server/`. For the PostgreSQL API tests, set `TEST_DATABASE_URL` in `server/.env` to a PostgreSQL database whose user can create schemas. These tests create and remove their own schema. The test run identifies which integration tests were skipped if the URL is unset.

## Notes

- `APP_TIME_ZONE` controls the calendar day and defaults to `Asia/Kolkata`. Month-to-date ends on the date selected in the report, and previous month covers the complete prior calendar month.
- A database constraint keeps each slot unique per account and date, including when two requests arrive at the same time.
- With more time I'd add a trend chart and automated browser tests for the main flows.
