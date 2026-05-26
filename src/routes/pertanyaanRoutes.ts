import { Router } from 'express';
import { ResultSetHeader, RowDataPacket } from 'mysql2';
import db from '../config/database';
import { authenticateToken, isAdmin } from '../middleware/auth';

type PertanyaanRow = RowDataPacket & {
  id_pertanyaan: string;
  id_survey: string;
  teks_pertanyaan: string;
  tipe_pertanyaan: string;
  opsi: string | string[] | null;
  depends_on_id?: string | null;
  depends_on_value?: string | null;
  kategori_chart?: string | null;
  created_at?: string;
};

type ChartRow = RowDataPacket & {
  label: string;
  jumlah: number | string;
  persentase?: number | string | null;
};

type ChartSummaryRow = RowDataPacket & {
  kategori: string;
  label: string;
  jumlah: number | string;
};

const router = Router();

const VALID_TIPE = [
  'pilihan_ganda',
  'isian_singkat',
  'isian_panjang',
  'skala',
  'checkbox',
  'provinsi',
  'text',
];

const DEFAULT_KATEGORI_CHART_OPTIONS = [
  { value: 'status_alumni', label: 'Status Alumni' },
  {
    value: 'status_pendidikan',
    label: 'Status Pendidikan',
    hint: 'Gunakan opsi jawaban seperti Masih Kuliah, Lulus, dan Cuti agar data riwayat kuliah alumni terbaca rapi.',
    recommendedQuestionType: 'pilihan_ganda',
    recommendedOptions: ['Masih Kuliah', 'Lulus', 'Cuti'],
  },
  { value: 'aktivitas_sekarang', label: 'Aktivitas Sekarang' },
  { value: 'universitas', label: 'Universitas' },
  { value: 'provinsi_univ', label: 'Provinsi Universitas' },
  { value: 'jalur_penerimaan', label: 'Jalur Penerimaan' },
  { value: 'jurusan', label: 'Jurusan' },
  { value: 'provinsi_kerja', label: 'Provinsi Kerja' },
  { value: 'perusahaan', label: 'Perusahaan' },
  { value: 'jabatan', label: 'Jabatan' },
  { value: 'kesan_pesan', label: 'Kesan Pesan' },
];

const DEFAULT_KATEGORI_CHART = DEFAULT_KATEGORI_CHART_OPTIONS.map((option) => option.value);

const normalizeKategoriChart = (kategoriChart: unknown) => {
  if (kategoriChart === null || kategoriChart === undefined) {
    return null;
  }

  const normalized = String(kategoriChart)
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLocaleLowerCase('id-ID')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/_+/g, '_');

  return normalized || null;
};

const normalizeOpsi = (tipe: string, opsiRaw: unknown) => {
  const tipeHasOpsi = tipe === 'pilihan_ganda' || tipe === 'checkbox';
  if (!tipeHasOpsi) {
    return null;
  }

  let arr: unknown[] = [];
  if (Array.isArray(opsiRaw)) {
    arr = opsiRaw;
  } else if (typeof opsiRaw === 'string') {
    try {
      const parsed = JSON.parse(opsiRaw);
      arr = Array.isArray(parsed) ? parsed : [];
    } catch {
      arr = [];
    }
  }

  const filtered = arr
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter(Boolean);

  return filtered.length > 0 ? JSON.stringify(filtered) : null;
};

const parseOpsiFromDb = (opsiRaw: unknown): string[] => {
  if (!opsiRaw) {
    return [];
  }

  if (Array.isArray(opsiRaw)) {
    return opsiRaw.map(String);
  }

  try {
    const parsed = JSON.parse(String(opsiRaw));
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
};

const formatPertanyaan = (row: PertanyaanRow) => ({
  ...row,
  opsi: parseOpsiFromDb(row.opsi),
});

const getKategoriChartValue = (kategoriChart: unknown) => {
  return normalizeKategoriChart(kategoriChart);
};

router.get('/survey/pertanyaan/kategori-chart', authenticateToken, isAdmin, async (_req, res) => {
  return res.json({ data: DEFAULT_KATEGORI_CHART_OPTIONS });
});

router.get('/survey/:id_survey/pertanyaan', authenticateToken, async (req, res) => {
  const { id_survey } = req.params;

  try {
    const [rows] = await db.query<PertanyaanRow[]>(
      `SELECT *
       FROM pertanyaansurvey
       WHERE id_survey = ?
       ORDER BY id_pertanyaan ASC`,
      [id_survey]
    );

    return res.json({ data: rows.map(formatPertanyaan) });
  } catch (error: any) {
    console.error('[GET pertanyaan]', error.message);
    return res.status(500).json({ message: 'Gagal mengambil data pertanyaan.' });
  }
});

router.post('/survey/pertanyaan', authenticateToken, isAdmin, async (req, res) => {
  const {
    id_survey,
    teks_pertanyaan,
    tipe_pertanyaan,
    opsi,
    depends_on_id,
    depends_on_value,
    kategori_chart,
  } = req.body;

  if (!id_survey || !String(id_survey).trim()) {
    return res.status(400).json({ message: 'id_survey wajib diisi.' });
  }

  if (!teks_pertanyaan || !String(teks_pertanyaan).trim()) {
    return res.status(400).json({ message: 'Teks pertanyaan wajib diisi.' });
  }

  if (!tipe_pertanyaan || !VALID_TIPE.includes(tipe_pertanyaan)) {
    return res.status(400).json({
      message: `Tipe pertanyaan tidak valid. Pilihan: ${VALID_TIPE.join(', ')}.`,
    });
  }

  const opsiNormalized = normalizeOpsi(tipe_pertanyaan, opsi);
  if ((tipe_pertanyaan === 'pilihan_ganda' || tipe_pertanyaan === 'checkbox') && parseOpsiFromDb(opsiNormalized).length < 2) {
    return res.status(400).json({
      message: 'Pertanyaan tipe ini membutuhkan minimal 2 opsi jawaban.',
    });
  }

  const id_pertanyaan = `PRT${Date.now()}`;

  try {
    await db.query(
      `INSERT INTO pertanyaansurvey
        (id_pertanyaan, id_survey, teks_pertanyaan, tipe_pertanyaan, opsi,
         depends_on_id, depends_on_value, kategori_chart)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id_pertanyaan,
        String(id_survey).trim(),
        String(teks_pertanyaan).trim(),
        tipe_pertanyaan,
        opsiNormalized,
        depends_on_id || null,
        depends_on_value || null,
        getKategoriChartValue(kategori_chart),
      ]
    );

    const [rows] = await db.query<PertanyaanRow[]>(
      'SELECT * FROM pertanyaansurvey WHERE id_pertanyaan = ? LIMIT 1',
      [id_pertanyaan]
    );

    return res.status(201).json({
      message: 'Pertanyaan berhasil ditambahkan.',
      data: rows[0] ? formatPertanyaan(rows[0]) : { id_pertanyaan },
    });
  } catch (error: any) {
    console.error('[POST pertanyaan]', error.message);
    return res.status(500).json({ message: 'Gagal menyimpan pertanyaan.' });
  }
});

router.put('/survey/pertanyaan/:id_pertanyaan', authenticateToken, isAdmin, async (req, res) => {
  const { id_pertanyaan } = req.params;
  const {
    teks_pertanyaan,
    tipe_pertanyaan,
    opsi,
    depends_on_id,
    depends_on_value,
    kategori_chart,
  } = req.body;

  if (!teks_pertanyaan || !String(teks_pertanyaan).trim()) {
    return res.status(400).json({ message: 'Teks pertanyaan wajib diisi.' });
  }

  if (!tipe_pertanyaan || !VALID_TIPE.includes(tipe_pertanyaan)) {
    return res.status(400).json({
      message: `Tipe pertanyaan tidak valid. Pilihan: ${VALID_TIPE.join(', ')}.`,
    });
  }

  const opsiNormalized = normalizeOpsi(tipe_pertanyaan, opsi);
  if ((tipe_pertanyaan === 'pilihan_ganda' || tipe_pertanyaan === 'checkbox') && parseOpsiFromDb(opsiNormalized).length < 2) {
    return res.status(400).json({
      message: 'Pertanyaan tipe ini membutuhkan minimal 2 opsi jawaban.',
    });
  }

  try {
    const [result] = await db.query<ResultSetHeader>(
      `UPDATE pertanyaansurvey
       SET teks_pertanyaan = ?,
           tipe_pertanyaan = ?,
           opsi = ?,
           depends_on_id = ?,
           depends_on_value = ?,
           kategori_chart = ?
       WHERE id_pertanyaan = ?`,
      [
        String(teks_pertanyaan).trim(),
        tipe_pertanyaan,
        opsiNormalized,
        depends_on_id || null,
        depends_on_value || null,
        getKategoriChartValue(kategori_chart),
        id_pertanyaan,
      ]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Pertanyaan tidak ditemukan.' });
    }

    const [rows] = await db.query<PertanyaanRow[]>(
      'SELECT * FROM pertanyaansurvey WHERE id_pertanyaan = ? LIMIT 1',
      [id_pertanyaan]
    );

    return res.json({
      message: 'Pertanyaan berhasil diperbarui.',
      data: rows[0] ? formatPertanyaan(rows[0]) : null,
    });
  } catch (error: any) {
    console.error('[PUT pertanyaan]', error.message);
    return res.status(500).json({ message: 'Gagal memperbarui pertanyaan.' });
  }
});

router.delete('/survey/pertanyaan/:id_pertanyaan', authenticateToken, isAdmin, async (req, res) => {
  const { id_pertanyaan } = req.params;

  try {
    const [dependents] = await db.query<PertanyaanRow[]>(
      'SELECT id_pertanyaan FROM pertanyaansurvey WHERE depends_on_id = ?',
      [id_pertanyaan]
    );

    if (dependents.length > 0) {
      return res.status(400).json({
        message: 'Pertanyaan ini tidak bisa dihapus karena dipakai sebagai kondisi oleh pertanyaan lain.',
        dependents: dependents.map((row) => row.id_pertanyaan),
      });
    }

    const [result] = await db.query<ResultSetHeader>(
      'DELETE FROM pertanyaansurvey WHERE id_pertanyaan = ?',
      [id_pertanyaan]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Pertanyaan tidak ditemukan.' });
    }

    return res.json({ message: 'Pertanyaan berhasil dihapus.' });
  } catch (error: any) {
    console.error('[DELETE pertanyaan]', error.message);
    return res.status(500).json({ message: 'Gagal menghapus pertanyaan.' });
  }
});

router.get('/dashboard/chart/:kategori', authenticateToken, isAdmin, async (req, res) => {
  const kategori = normalizeKategoriChart(req.params.kategori);
  const { id_survey, tahun } = req.query;

  if (!kategori) {
    return res.status(400).json({
      message: `Kategori tidak valid. Contoh pilihan awal: ${DEFAULT_KATEGORI_CHART.join(', ')}.`,
    });
  }

  try {
    let query = `
      SELECT
        js.jawaban AS label,
        COUNT(*) AS jumlah,
        COUNT(*) * 100.0 / SUM(COUNT(*)) OVER () AS persentase
      FROM jawabansurvey js
      JOIN pertanyaansurvey ps ON js.id_pertanyaan = ps.id_pertanyaan
      JOIN survey s ON js.id_survey = s.id_survey
      WHERE ps.kategori_chart = ?
        AND js.jawaban IS NOT NULL
        AND js.jawaban != ''
    `;
    const params: Array<string | number> = [kategori];

    if (typeof id_survey === 'string' && id_survey.trim()) {
      query += ' AND js.id_survey = ?';
      params.push(id_survey.trim());
    }

    if (typeof tahun === 'string' && tahun.trim()) {
      query += ' AND s.tahun_survey = ?';
      params.push(tahun.trim());
    }

    query += ' GROUP BY js.jawaban ORDER BY jumlah DESC';

    const [rows] = await db.query<ChartRow[]>(query, params);
    const total = rows.reduce((sum, row) => sum + Number(row.jumlah), 0);

    return res.json({
      kategori,
      total,
      data: rows.map((row) => ({
        label: row.label,
        jumlah: Number(row.jumlah),
        persentase: Number(Number(row.persentase || 0).toFixed(1)),
      })),
    });
  } catch (error: any) {
    console.error('[GET chart]', error.message);
    return res.status(500).json({ message: 'Gagal mengambil data chart.' });
  }
});

router.get('/dashboard/chart-summary', authenticateToken, isAdmin, async (req, res) => {
  const { id_survey, tahun } = req.query;

  try {
    let baseWhere = "WHERE ps.kategori_chart IS NOT NULL AND js.jawaban != ''";
    const params: Array<string | number> = [];

    if (typeof id_survey === 'string' && id_survey.trim()) {
      baseWhere += ' AND js.id_survey = ?';
      params.push(id_survey.trim());
    }

    if (typeof tahun === 'string' && tahun.trim()) {
      baseWhere += ' AND s.tahun_survey = ?';
      params.push(tahun.trim());
    }

    const [rows] = await db.query<ChartSummaryRow[]>(
      `SELECT
         ps.kategori_chart AS kategori,
         js.jawaban AS label,
         COUNT(*) AS jumlah
       FROM jawabansurvey js
       JOIN pertanyaansurvey ps ON js.id_pertanyaan = ps.id_pertanyaan
       JOIN survey s ON js.id_survey = s.id_survey
       ${baseWhere}
       GROUP BY ps.kategori_chart, js.jawaban
       ORDER BY ps.kategori_chart, jumlah DESC`,
      params
    );

    const summary: Record<string, { total: number; data: Array<{ label: string; jumlah: number; persentase?: number }> }> = {};

    for (const row of rows) {
      if (!summary[row.kategori]) {
        summary[row.kategori] = { total: 0, data: [] };
      }

      const jumlah = Number(row.jumlah);
      summary[row.kategori].data.push({ label: row.label, jumlah });
      summary[row.kategori].total += jumlah;
    }

    for (const kategoriKey of Object.keys(summary)) {
      const total = summary[kategoriKey].total;
      summary[kategoriKey].data = summary[kategoriKey].data.map((item) => ({
        ...item,
        persentase: total > 0 ? Number(((item.jumlah / total) * 100).toFixed(1)) : 0,
      }));
    }

    return res.json({ data: summary });
  } catch (error: any) {
    console.error('[GET chart-summary]', error.message);
    return res.status(500).json({ message: 'Gagal mengambil ringkasan chart.' });
  }
});

export default router;
