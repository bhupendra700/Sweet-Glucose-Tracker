# Sweety Glucose Tracker

Sweety is a personal blood glucose log built with React, Express, and PostgreSQL. Patients can save up to four readings per day, browse their reading history, and review daily and monthly reports. Doctors can view reports for their assigned patients.

[Feature demos](#feature-demos) · [Docker Compose](#run-with-docker-compose) · [Frontend and backend tests](#tests)

## Run with Docker Compose

From the project root, start the app and PostgreSQL, then load the demo accounts.

```sh
docker compose up --build --wait
docker compose exec app npm run db:seed
```

Open [http://localhost:3000](http://localhost:3000). The app runs on localhost and PostgreSQL uses a named volume on the internal Compose network. Set `SWEETY_PORT` in your shell if port 3000 is in use. `docker compose down` stops the containers and keeps the database volume.

## Run locally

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

Open [http://localhost:5173](http://localhost:5173). If you're upgrading an existing database, run `npm run db:setup` to add the doctor role and assignments to the existing tables.

The Vite dev server proxies API calls to port 3000 by default. If you change the server's `PORT`, set `PORT` to the same value in the terminal running Vite.

To run from one terminal after setup, run `npm run build` in `client/` and `npm start` in `server/`. Express serves the built UI and API together at [http://localhost:3000](http://localhost:3000). Use `NODE_ENV=production` behind HTTPS to enable secure session cookies.

## Demo accounts and reports

| Role | Email | Demo password |
| --- | --- | --- |
| Patient | `demo@example.test` | `sweety-demo` |
| Doctor | `doctor@example.test` | `sweety-demo` |

The development seed assigns the demo patient to the demo doctor and creates synthetic readings. You can run it again without duplicating readings or assignments.

### Managing doctor assignments

Signup creates patient accounts. To grant doctor access, register a dedicated account and run the following as a database operator. Replace the two example emails with the existing doctor and patient account emails.

```sql
BEGIN;
UPDATE users SET role = 'doctor' WHERE email = 'clinician@example.test';

INSERT INTO doctor_patients (doctor_id, patient_id)
SELECT doctor.id, patient.id
FROM users AS doctor CROSS JOIN users AS patient
WHERE doctor.email = 'clinician@example.test' AND doctor.role = 'doctor'
  AND patient.email = 'patient@example.test' AND patient.role = 'patient'
ON CONFLICT DO NOTHING;
COMMIT;
```

Delete an assignment from `doctor_patients` to revoke access. Doctor reports are read-only, and the server checks the assignment on each request.

## Feature demos

These screenshots use synthetic readings from the [demo accounts](#demo-accounts-and-reports).

### Pagination

**Reading history** shows ten readings per page. This screenshot shows the second page, reached using **Next** on page one.

![Reading history on page 2 of 2, with four readings and Previous and Next controls](docs/screenshots/pagination.png)

### Monthly chart

The **Month to date** and **Previous month** tabs plot one average per day with readings. **View chart data** lists the plotted values in a table.

![Previous-month report showing summary statistics and a line chart of daily glucose averages](docs/screenshots/previous-month.png)

### Doctor role

The doctor selects an **Assigned patient** and reviews that patient's readings and reports in a read-only view.

![Doctor dashboard with Demo Patient selected, showing report statistics and daily readings](docs/screenshots/doctor-role.png)

### Daily tracker

![Patient dashboard showing the daily report, three glucose readings, and the add-reading form](docs/screenshots/daily.png)

## API

| Method | Endpoint | Purpose |
| --- | --- | --- |
| POST | `/api/auth/signup` | Register with `name`, `email` and `password`. |
| POST | `/api/auth/login` | Log in with `email` and `password` and receive a session cookie. |
| GET | `/api/auth/me` | Read the current session's user. |
| POST | `/api/auth/logout` | End the current session. |
| GET | `/api/readings` | List your readings. Filter with `date=YYYY-MM-DD` or paginate with `?page=1&limit=20`. |
| POST | `/api/readings` | Add a reading using `date`, `slot` and `value`. |
| PUT | `/api/readings/:id` | Update one of your readings using the same fields. |
| DELETE | `/api/readings/:id` | Delete one of your readings. |
| GET | `/api/reports` | Get all three report periods for `?date=YYYY-MM-DD`. The date defaults to today. Doctor requests must include an assigned `patientId`. |
| GET | `/api/doctor/patients` | List patients assigned to the signed-in doctor. |

Dates use `YYYY-MM-DD`. Slots 1–4 are morning fasting, after breakfast, after lunch, and after dinner. Send glucose values in mg/dL as whole numbers between 40 and 600.

When `page` or `limit` is supplied, the readings endpoint includes a `pagination` object with `page`, `limit`, `total`, and `totalPages`. Page numbers start at 1 and the limit is at most 100. The date filter can be combined with pagination.

## Tests

Run `npm test` from `server/`. For the PostgreSQL API tests, set `TEST_DATABASE_URL` in `server/.env` to a PostgreSQL database whose user can create schemas. These tests create and remove their own schema. The test run identifies which integration tests were skipped if the URL is unset.

Run `npm test` from `client/` for the [React Testing Library tests](client/test/readings.test.jsx). They cover adding and editing readings, invalid values, and duplicate time slots.

## Notes

- `APP_TIME_ZONE` controls the calendar day and defaults to `Asia/Kolkata`. Month-to-date ends on the date selected in the report, and previous month covers the complete prior calendar month.
- A database constraint keeps each slot unique per account and date, including when two requests arrive at the same time.
- With more time I'd add automated browser tests for the full patient and doctor flows.
