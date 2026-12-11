import { Router } from 'express';

export function doctorRouter(db) {
  const router = Router();
  router.get('/patients', async (req, res) => {
    const { rows: patients } = await db.query(
      `SELECT patient.id, patient.name
       FROM doctor_patients
       JOIN users AS patient ON patient.id = patient_id AND patient.role = 'patient'
       JOIN users AS doctor ON doctor.id = doctor_id AND doctor.role = 'doctor'
       WHERE doctor_id = $1
       ORDER BY lower(patient.name), patient.id`,
      [req.user.id],
    );
    res.json({ patients });
  });
  return router;
}
