import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import db from '../config/database';
import { RowDataPacket } from 'mysql2';
import { createLog } from './logController';

export const submitJawaban = async (req: AuthRequest, res: Response) => {
  try {
    const { id_pertanyaan, teksjawaban, id_survey } = req.body;
    const id_alumni = req.user?.id;

    if (!id_pertanyaan || !teksjawaban) {
      return res.status(400).json({ message: 'Required fields missing' });
    }

    const id_jawaban = `JWB${Date.now()}`;

    await db.query(
      'INSERT INTO jawabansurvey (id_jawaban, id_alumni, id_pertanyaan, teksjawaban) VALUES (?, ?, ?, ?)',
      [id_jawaban, id_alumni, id_pertanyaan, teksjawaban]
    );

    // ================= CEK SUDAH PERNAH ISI BELUM =================
    const [check] = await db.query<RowDataPacket[]>(
      `SELECT j.id_jawaban 
       FROM jawabansurvey j
       JOIN pertanyaansurvey p ON j.id_pertanyaan = p.id_pertanyaan
       WHERE j.id_alumni = ? AND p.id_survey = ?`,
      [id_alumni, id_survey]
    );

    // kalau ini jawaban pertama → baru buat log
    if (check.length === 1) {
      const [alumniRows] = await db.query<RowDataPacket[]>(
        'SELECT nama FROM alumni WHERE id_alumni = ?',
        [id_alumni]
      );

      const nama = alumniRows[0]?.nama || '';

      await createLog(
        id_alumni || '',
        nama,
        'alumni',
        `Mengisi survey ID ${id_survey}`,
        'survey'
      );
    }

    res.status(201).json({ message: 'Jawaban submitted successfully' });

  } catch (error) {
    console.error('Submit jawaban error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

export const getJawabanBySurvey = async (req: AuthRequest, res: Response) => {
  try {
    const { id_survey } = req.params;

    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT j.*, p.teks_pertanyaan, a.nama as nama_alumni
       FROM jawabansurvey j
       JOIN pertanyaansurvey p ON j.id_pertanyaan = p.id_pertanyaan
       JOIN alumni a ON j.id_alumni = a.id_alumni
       WHERE p.id_survey = ?`,
      [id_survey]
    );

    res.json({ data: rows });
  } catch (error) {
    console.error('Get jawaban error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};