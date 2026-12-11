CREATE TABLE IF NOT EXISTS users (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL,
    email text NOT NULL UNIQUE,
    password_hash text NOT NULL
);

ALTER TABLE users ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'patient'
    CHECK (role IN ('patient', 'doctor'));

CREATE TABLE IF NOT EXISTS doctor_patients (
    doctor_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    patient_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (doctor_id, patient_id),
    CHECK (doctor_id <> patient_id)
);

CREATE TABLE IF NOT EXISTS sessions (
    token_hash text PRIMARY KEY,
    user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS readings (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reading_date date NOT NULL,
    slot smallint NOT NULL CHECK (slot BETWEEN 1 AND 4),
    value smallint NOT NULL CHECK (value BETWEEN 40 AND 600),
    CONSTRAINT readings_user_date_slot_key UNIQUE (user_id, reading_date, slot)
);
