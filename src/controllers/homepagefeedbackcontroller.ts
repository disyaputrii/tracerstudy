// src/controllers/homepageFeedbackController.ts
// Controller untuk menyimpan & membaca kesan/pesan alumni yang dipilih admin
// untuk ditampilkan di halaman Beranda.
//
// Menggantikan: localStorage "homepage_alumni_feedback"

import { Response } from "express";
import { AuthRequest } from "../middleware/auth";
import db from "../config/database";
import { RowDataPacket, ResultSetHeader } from "mysql2";

// ─── Types ────────────────────────────────────────────────────────────────────

interface FeedbackRow extends RowDataPacket {
  id: number;
  feedback_key: string;
  survey_id: string;
  question_id: string;
  alumni_name: string;
  alumni_year: string;
  alumni_kelas: string;
  feedback_text: string;
  created_at: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const str = (v: unknown) => String(v ?? "").trim();
const firstText = (...values: unknown[]) => {
  for (const value of values) {
    const text = str(value);
    if (text) {
      return text;
    }
  }
  return "";
};

const toPublic = (row: FeedbackRow) => ({
  key: row.feedback_key,
  surveyId: row.survey_id,
  questionId: row.question_id,
  name: row.alumni_name,
  year: row.alumni_year,
  kelas: row.alumni_kelas,
  text: row.feedback_text,
});

// ─── GET /api/homepage-feedback ───────────────────────────────────────────────
// Publik — dipakai Beranda.tsx untuk load kesan/pesan yang dipilih admin.

export const getHomepageFeedback = async (_req: AuthRequest, res: Response) => {
  try {
    const [rows] = await db.query<FeedbackRow[]>(
      "SELECT * FROM homepage_feedback ORDER BY created_at DESC"
    );
    return res.json({ data: rows.map(toPublic) });
  } catch (err: any) {
    console.error(err);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

// ─── POST /api/homepage-feedback ─────────────────────────────────────────────
// Admin only — tambah satu kesan/pesan ke beranda (toggle on).

export const addHomepageFeedback = async (req: AuthRequest, res: Response) => {
  try {
    const body = req.body as Record<string, unknown>;
    const key = firstText(body.key, body.feedback_key);
    const surveyId = firstText(body.surveyId, body.id_survey, body.survey_id);
    const questionId = firstText(body.questionId, body.id_pertanyaan, body.question_id);
    const name = firstText(body.name, body.alumni_name, body.nama_alumni);
    const year = firstText(body.year, body.alumni_year, body.angkatan);
    const kelas = firstText(body.kelas, body.alumni_kelas);
    const text = firstText(body.text, body.feedback_text, body.jawaban);

    if (!key || !text) {
      return res.status(400).json({ message: "key dan text wajib diisi" });
    }

    // Gunakan INSERT IGNORE agar idempotent — klik dua kali tidak error.
    await db.query<ResultSetHeader>(
      `INSERT IGNORE INTO homepage_feedback
         (feedback_key, survey_id, question_id, alumni_name, alumni_year, alumni_kelas, feedback_text)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        key,
        surveyId,
        questionId,
        name || "Alumni SMASPTA",
        year,
        kelas,
        text,
      ]
    );

    return res.status(201).json({ message: "Kesan/pesan ditambahkan ke beranda" });
  } catch (err: any) {
    console.error(err);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

// ─── DELETE /api/homepage-feedback ───────────────────────────────────────────
// Admin only — hapus satu kesan/pesan dari beranda (toggle off).
// Body: { key: string }

export const removeHomepageFeedback = async (req: AuthRequest, res: Response) => {
  try {
    const key = firstText(
      req.body?.key,
      req.body?.feedback_key,
      req.query?.key,
      req.query?.feedback_key
    );
    if (!key) {
      return res.status(400).json({ message: "key wajib diisi" });
    }

    const [result] = await db.query<ResultSetHeader>(
      "DELETE FROM homepage_feedback WHERE feedback_key = ?",
      [key]
    );

    if (result.affectedRows === 0) {
      // Sudah tidak ada — anggap berhasil (idempotent).
      return res.json({ message: "Kesan/pesan tidak ditemukan (sudah dihapus)" });
    }

    return res.json({ message: "Kesan/pesan disembunyikan dari beranda" });
  } catch (err: any) {
    console.error(err);
    return res.status(500).json({ message: 'Internal server error' });
  }
};
