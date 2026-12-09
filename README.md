# Sweety Glucose Tracker

Sweety lets a patient record a blood glucose value for each of four daily time slots. Accounts and readings are stored in PostgreSQL and served through an Express API.

## Run the API

1. Install Node.js 22 or later and PostgreSQL.
2. Create an empty PostgreSQL database named `sweety` with `createdb -U postgres sweety` or pgAdmin.
3. In `server/`, copy `.env.example` to `.env` and set `DATABASE_URL` to your database's connection string.
4. Run these commands from `server/`.

```sh
npm ci
npm run db:setup
npm run dev
```

The API listens at `http://localhost:3000/api` by default.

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

Dates use `YYYY-MM-DD`. Slots 1 through 4 are morning fasting, after breakfast, after lunch and after dinner. Send the glucose value in mg/dl as a whole number.

## Tests

Run `npm test` from `server/`. For API integration tests, set `TEST_DATABASE_URL` in `server/.env` to a PostgreSQL database where the connected user can create schemas. The tests create and remove an isolated schema on each run.

## Notes

- `APP_TIME_ZONE` sets the calendar used to validate future dates and defaults to `Asia/Kolkata`.
- PostgreSQL enforces one reading per slot per date per patient. The four supported slots also enforce the daily limit when requests arrive at the same time.
