import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import db from '../config/database';
import { RowDataPacket } from 'mysql2';
import { createLog } from './logController';

type SurveyRow = RowDataPacket & {
  id_survey: string;
  nama_survey: string;
  tahun_survey: string | number | number[] | string[] | null;
  is_active: number;
  tanggal_pembuatan?: string;
};

const normalizeFreeTextAnswer = (value: unknown) =>
  String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ');

const buildAnswerAggregationKey = (value: unknown) =>
  normalizeFreeTextAnswer(value).toLocaleLowerCase('id-ID');

const formatAnswerDisplayLabel = (value: string) =>
  value
    .toLocaleLowerCase('id-ID')
    .replace(/\b\p{L}/gu, (char) => char.toLocaleUpperCase('id-ID'));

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

const parseSurveyYears = (value: SurveyRow['tahun_survey']): string[] => {
  if (Array.isArray(value)) {
    return value.map(String).map((year) => year.trim()).filter(Boolean);
  }

  if (value === null || value === undefined) {
    return [];
  }

  const raw = String(value).trim();
  if (!raw) {
    return [];
  }

  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.map(String).map((year) => year.trim()).filter(Boolean);
    }
  } catch {
    // Fallback ke format lama yang masih satu tahun.
  }

  return [raw];
};

const normalizeSurveyYears = (input: unknown): string[] => {
  const values = Array.isArray(input) ? input : [input];

  return [...new Set(
    values
      .map((value) => String(value ?? '').trim())
      .filter((value) => /^\d{4}$/.test(value))
  )];
};

const formatSurveyRow = (survey: SurveyRow) => ({
  ...survey,
  tahun_survey: parseSurveyYears(survey.tahun_survey),
  is_active: survey.is_active === 1,
});

const getSurveyTargetYears = async (id: string) => {
  const [surveyRows] = await db.query<SurveyRow[]>(
    'SELECT id_survey, nama_survey, tahun_survey, is_active FROM survey WHERE id_survey = ? LIMIT 1',
    [id]
  );

  if (surveyRows.length === 0) {
    return null;
  }

  const survey = surveyRows[0];
  return {
    survey,
    years: parseSurveyYears(survey.tahun_survey),
  };
};

// ========== SURVEY ==========
export const getAllSurvey = async (req: AuthRequest, res: Response) => {
  try {
    const role = req.user?.role;

    if (role === 'alumni') {
      const [alumniRows] = await db.query<RowDataPacket[]>(
        'SELECT tahun_lulus FROM alumni WHERE id_alumni = ?',
        [req.user?.id]
      );

      if (alumniRows.length === 0) {
        return res.status(404).json({ message: 'Data alumni tidak ditemukan' });
      }

      const tahunLulus = String(alumniRows[0].tahun_lulus ?? '').trim();
      const [allSurvey] = await db.query<SurveyRow[]>(
        'SELECT * FROM survey WHERE is_active = 1 ORDER BY tanggal_pembuatan DESC'
      );

      const rows = allSurvey
        .filter((survey) => parseSurveyYears(survey.tahun_survey).includes(tahunLulus))
        .map(formatSurveyRow);

      return res.json({ data: rows });
    }

    const [rows] = await db.query<SurveyRow[]>(
      'SELECT * FROM survey ORDER BY tanggal_pembuatan DESC'
    );

    return res.json({ data: rows.map(formatSurveyRow) });
  } catch (error: any) {
    console.error('GET ALL SURVEY ERROR:', error.message);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const createSurvey = async (req: AuthRequest, res: Response) => {
  try {
    const { nama_survey, tahun_survey } = req.body;
    const role = req.user?.role;
    const creatorId = req.user?.id;

    if (!nama_survey || tahun_survey === undefined || tahun_survey === null) {
      return res.status(400).json({ message: 'nama_survey dan tahun_survey wajib diisi' });
    }

    if (!creatorId || !role) {
      return res.status(401).json({ message: 'User tidak terautentikasi' });
    }

    if (role !== 'admin' && role !== 'superadmin') {
      return res.status(403).json({ message: 'Hanya admin atau superadmin yang dapat membuat survey' });
    }

    const targetYears = normalizeSurveyYears(tahun_survey);
    if (targetYears.length === 0) {
      return res.status(400).json({ message: 'tahun_survey harus berisi minimal satu tahun lulus yang valid' });
    }

    const id_survey = `SR${Date.now()}`;
    const id_admin = role === 'admin' ? creatorId : null;
    const id_superadmin = role === 'superadmin' ? creatorId : null;

    await db.query(
      `INSERT INTO survey (id_survey, id_admin, id_superadmin, role_pembuat, nama_survey, tahun_survey, is_active, tanggal_pembuatan)
       VALUES (?, ?, ?, ?, ?, ?, ?, NOW())`,
      [id_survey, id_admin, id_superadmin, role, nama_survey, JSON.stringify(targetYears), 0]
    );

    await createLog(creatorId, req.user?.username || '', role, 'Menambah survey baru', 'survey');

    return res.status(201).json({
      message: 'Survey berhasil dibuat',
      data: {
        id_survey,
        nama_survey,
        tahun_survey: targetYears,
        is_active: false,
        created_by: {
          id: creatorId,
          username: req.user?.username,
          role,
        },
        id_admin,
        id_superadmin,
        role_pembuat: role,
      },
    });
  } catch (error: any) {
    console.error('CREATE SURVEY ERROR:', error.message);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const updateSurveyStatus = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { is_active } = req.body;
    const actorId = req.user?.id;
    const role = req.user?.role;

    if (typeof is_active !== 'boolean') {
      return res.status(400).json({ message: 'is_active harus bernilai boolean' });
    }

    const [existingSurvey] = await db.query<RowDataPacket[]>(
      'SELECT id_survey, nama_survey, is_active FROM survey WHERE id_survey = ? LIMIT 1',
      [id]
    );

    if (existingSurvey.length === 0) {
      return res.status(404).json({ message: 'Survey tidak ditemukan' });
    }

    await db.query(
      'UPDATE survey SET is_active = ? WHERE id_survey = ?',
      [is_active ? 1 : 0, id]
    );

    if (actorId && role) {
      await createLog(
        actorId,
        req.user?.username || '',
        role,
        `${is_active ? 'Mengaktifkan' : 'Menonaktifkan'} survey ${existingSurvey[0].nama_survey}`,
        'survey'
      );
    }

    return res.json({
      message: `Survey berhasil ${is_active ? 'diaktifkan' : 'dinonaktifkan'}`,
      data: {
        id_survey: id,
        is_active,
      },
    });
  } catch (error: any) {
    console.error('UPDATE SURVEY STATUS ERROR:', error.message);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const updateSurvey = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { nama_survey, tahun_survey } = req.body;
    const actorId = req.user?.id;
    const role = req.user?.role;

    if (!nama_survey || tahun_survey === undefined || tahun_survey === null) {
      return res.status(400).json({ message: 'nama_survey dan tahun_survey wajib diisi' });
    }

    const targetYears = normalizeSurveyYears(tahun_survey);
    if (targetYears.length === 0) {
      return res.status(400).json({ message: 'tahun_survey harus berisi minimal satu tahun lulus yang valid' });
    }

    const [existingSurvey] = await db.query<RowDataPacket[]>(
      'SELECT id_survey, nama_survey FROM survey WHERE id_survey = ? LIMIT 1',
      [id]
    );

    if (existingSurvey.length === 0) {
      return res.status(404).json({ message: 'Survey tidak ditemukan' });
    }

    await db.query(
      'UPDATE survey SET nama_survey = ?, tahun_survey = ? WHERE id_survey = ?',
      [String(nama_survey).trim(), JSON.stringify(targetYears), id]
    );

    if (actorId && role) {
      await createLog(
        actorId,
        req.user?.username || '',
        role,
        `Memperbarui survey ${existingSurvey[0].nama_survey}`,
        'survey'
      );
    }

    return res.json({
      message: 'Survey berhasil diperbarui',
      data: {
        id_survey: id,
        nama_survey: String(nama_survey).trim(),
        tahun_survey: targetYears,
      },
    });
  } catch (error: any) {
    console.error('UPDATE SURVEY ERROR:', error.message);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const deleteSurvey = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    await db.query('DELETE FROM survey WHERE id_survey = ?', [id]);
    return res.json({ message: 'Survey berhasil dihapus' });
  } catch (error) {
    return res.status(500).json({ message: 'Internal server error' });
  }
};

// ========== PERTANYAAN ==========
export const getPertanyaanBySurvey = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const [rows] = await db.query<RowDataPacket[]>(
      'SELECT * FROM pertanyaansurvey WHERE id_survey = ? ORDER BY id_pertanyaan',
      [id]
    );
    return res.json({ data: rows });
  } catch (error) {
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const createPertanyaan = async (req: AuthRequest, res: Response) => {
  try {
    const {
      id_survey,
      teks_pertanyaan,
      tipe_pertanyaan,
      opsi,
      depends_on_id,
      depends_on_value,
      kategori_chart,
    } = req.body;

    const id_pertanyaan = `PRT${Date.now()}`;

    await db.query(
      `INSERT INTO pertanyaansurvey
        (id_pertanyaan, id_survey, teks_pertanyaan, tipe_pertanyaan, opsi,
         depends_on_id, depends_on_value, kategori_chart)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id_pertanyaan,
        id_survey,
        teks_pertanyaan,
        tipe_pertanyaan,
        opsi ? JSON.stringify(opsi) : null,
        depends_on_id || null,
        depends_on_value || null,
        normalizeKategoriChart(kategori_chart),
      ]
    );

    return res.status(201).json({ message: 'Pertanyaan berhasil ditambahkan' });
  } catch (error: any) {
    console.error(error.message);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const deletePertanyaan = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    await db.query('DELETE FROM pertanyaansurvey WHERE id_pertanyaan = ?', [id]);
    return res.json({ message: 'Pertanyaan berhasil dihapus' });
  } catch (error) {
    return res.status(500).json({ message: 'Internal server error' });
  }
};

// ========== JAWABAN ==========
export const getSurveyBySurveyId = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const id_alumni = req.user?.id;

    const [surveyRows] = await db.query<RowDataPacket[]>(
      'SELECT is_active FROM survey WHERE id_survey = ? LIMIT 1',
      [id]
    );

    if (surveyRows.length === 0) {
      return res.status(404).json({ message: 'Survey tidak ditemukan' });
    }

    const [rows] = await db.query<RowDataPacket[]>(
      'SELECT * FROM jawabansurvey WHERE id_survey = ? AND id_alumni = ? LIMIT 1',
      [id, id_alumni]
    );

    return res.json({
      sudahIsi: rows.length > 0,
      isActive: surveyRows[0].is_active === 1,
    });
  } catch (error) {
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const submitJawaban = async (req: AuthRequest, res: Response) => {
  try {
    const { id_survey, jawaban } = req.body;
    const id_alumni = req.user?.id;

    const surveyData = await getSurveyTargetYears(id_survey);
    if (!surveyData) {
      return res.status(404).json({ message: 'Survey tidak ditemukan' });
    }

    if (surveyData.survey.is_active !== 1) {
      return res.status(403).json({ message: 'Survey sedang tidak aktif' });
    }

    const [alumniRows] = await db.query<RowDataPacket[]>(
      'SELECT tahun_lulus FROM alumni WHERE id_alumni = ? LIMIT 1',
      [id_alumni]
    );

    if (alumniRows.length === 0) {
      return res.status(404).json({ message: 'Data alumni tidak ditemukan' });
    }

    const tahunLulus = String(alumniRows[0].tahun_lulus ?? '').trim();
    if (!surveyData.years.includes(tahunLulus)) {
      return res.status(403).json({ message: 'Survey ini tidak ditujukan untuk tahun lulus Anda' });
    }

    const [existing] = await db.query<RowDataPacket[]>(
      'SELECT * FROM jawabansurvey WHERE id_survey = ? AND id_alumni = ? LIMIT 1',
      [id_survey, id_alumni]
    );

    if (existing.length > 0) {
      return res.status(400).json({ message: 'Anda sudah mengisi survey ini' });
    }

    for (const item of jawaban) {
      const id_jawaban = `JWB${Date.now()}${Math.random().toString(36).slice(2, 5)}`;
      const normalizedJawaban = normalizeFreeTextAnswer(item.jawaban);
      await db.query(
        'INSERT INTO jawabansurvey (id_jawaban, id_survey, id_alumni, id_pertanyaan, jawaban) VALUES (?, ?, ?, ?, ?)',
        [id_jawaban, id_survey, id_alumni, item.id_pertanyaan, normalizedJawaban]
      );
    }

    return res.json({ message: 'Jawaban berhasil dikirim' });
  } catch (error) {
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const updatePertanyaan = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const {
      teks_pertanyaan,
      tipe_pertanyaan,
      opsi,
      depends_on_id,
      depends_on_value,
      kategori_chart,
    } = req.body;

    await db.query(
      `UPDATE pertanyaansurvey
       SET teks_pertanyaan = ?,
           tipe_pertanyaan = ?,
           opsi = ?,
           depends_on_id = ?,
           depends_on_value = ?,
           kategori_chart = ?
       WHERE id_pertanyaan = ?`,
      [
        teks_pertanyaan,
        tipe_pertanyaan,
        opsi ? JSON.stringify(opsi) : null,
        depends_on_id || null,
        depends_on_value || null,
        normalizeKategoriChart(kategori_chart),
        id,
      ]
    );

    return res.json({ message: 'Pertanyaan berhasil diperbarui' });
  } catch (error: any) {
    console.error(error.message);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

// ========== REKAP PENGISIAN SURVEY ==========
export const getRekapSurvey = async (req: AuthRequest, res: Response) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const tahunLulusFilter = Array.isArray(req.query.tahun_lulus)
      ? req.query.tahun_lulus[0]
      : req.query.tahun_lulus;
    const kelasFilter = Array.isArray(req.query.kelas)
      ? req.query.kelas[0]
      : req.query.kelas;
    const angkatanFilter = Array.isArray(req.query.angkatan)
      ? req.query.angkatan[0]
      : req.query.angkatan;

    const surveyData = await getSurveyTargetYears(id);
    if (!surveyData) {
      return res.status(404).json({ message: 'Survey tidak ditemukan' });
    }

    let targetYears = surveyData.years;
    if (tahunLulusFilter && tahunLulusFilter !== 'all') {
      const requestedYears = normalizeSurveyYears(tahunLulusFilter);
      targetYears = targetYears.filter((year) => requestedYears.includes(year));
    }

    if (targetYears.length === 0) {
      return res.json({
        data: [],
        summary: { totalAlumni: 0, totalSudah: 0, totalBelum: 0, persentase: 0 },
        targetTahunLulus: surveyData.years,
      });
    }

    const params: Array<string> = [...targetYears];
    const placeholders = targetYears.map(() => '?').join(', ');
    let alumniQuery = `SELECT id_alumni, nama, kelas, angkatan, tahun_lulus
                       FROM alumni WHERE tahun_lulus IN (${placeholders})`;

    if (kelasFilter && kelasFilter !== 'all') {
      alumniQuery += ' AND kelas = ?';
      params.push(String(kelasFilter));
    }

    if (angkatanFilter && angkatanFilter !== 'all') {
      alumniQuery += ' AND angkatan = ?';
      params.push(String(angkatanFilter));
    }

    alumniQuery += ' ORDER BY tahun_lulus DESC, nama ASC';

    const [alumniList] = await db.query<RowDataPacket[]>(alumniQuery, params);
    const [sudahIsi] = await db.query<RowDataPacket[]>(
      'SELECT DISTINCT id_alumni FROM jawabansurvey WHERE id_survey = ?',
      [id]
    );
    const sudahIsiSet = new Set(sudahIsi.map((row) => row.id_alumni));

    const rekap = alumniList.map((alumni) => ({
      ...alumni,
      status: sudahIsiSet.has(alumni.id_alumni) ? 'sudah' : 'belum',
    }));

    const totalAlumni = rekap.length;
    const totalSudah = rekap.filter((row) => row.status === 'sudah').length;
    const totalBelum = totalAlumni - totalSudah;
    const persentase = totalAlumni > 0 ? Math.round((totalSudah / totalAlumni) * 100) : 0;

    return res.json({
      data: rekap,
      summary: { totalAlumni, totalSudah, totalBelum, persentase },
      targetTahunLulus: surveyData.years,
    });
  } catch (error: any) {
    return res.status(500).json({ message: 'Internal server error' });
  }
};

// ========== DETAIL HASIL SURVEY (per pertanyaan + statistik) ==========
export const getDetailHasilSurvey = async (req: AuthRequest, res: Response) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const kelas = Array.isArray(req.query.kelas) ? req.query.kelas[0] : req.query.kelas;
    const angkatan = Array.isArray(req.query.angkatan) ? req.query.angkatan[0] : req.query.angkatan;

    const [pertanyaan] = await db.query<RowDataPacket[]>(
      'SELECT * FROM pertanyaansurvey WHERE id_survey = ? ORDER BY id_pertanyaan', [id]
    );

    let alumniFilter = '';
    const filterParams: any[] = [];
    if (kelas && kelas !== 'all') {
      alumniFilter += ' AND a.kelas = ?';
      filterParams.push(kelas);
    }
    if (angkatan && angkatan !== 'all') {
      alumniFilter += ' AND a.angkatan = ?';
      filterParams.push(angkatan);
    }

    const result = await Promise.all(pertanyaan.map(async (p: any, index: number) => {
      const [jawaban] = await db.query<RowDataPacket[]>(
        `SELECT j.jawaban, j.id_alumni, a.nama, a.kelas, a.angkatan
         FROM jawabansurvey j
         JOIN alumni a ON j.id_alumni = a.id_alumni
         WHERE j.id_survey = ? AND j.id_pertanyaan = ? ${alumniFilter}`,
        [id, p.id_pertanyaan, ...filterParams]
      );

      let statistik: any[] = [];
      if (p.tipe_pertanyaan === 'pilihan_ganda' || p.tipe_pertanyaan === 'provinsi') {
        const countMap: Record<string, { label: string; value: number }> = {};
        jawaban.forEach((item: any) => {
          const normalizedValue = normalizeFreeTextAnswer(item.jawaban);
          const key = buildAnswerAggregationKey(normalizedValue);
          if (!key) return;

          if (!countMap[key]) {
            countMap[key] = {
              label: formatAnswerDisplayLabel(normalizedValue),
              value: 0,
            };
          }

          countMap[key].value += 1;
        });
        const total = jawaban.length;
        statistik = Object.values(countMap).map(({ label, value }) => ({
          label,
          value,
          persen: total > 0 ? Math.round((value / total) * 100) : 0,
        }));
      }

      return {
        ...p,
        nomor_pertanyaan: index + 1,
        kode_pertanyaan: `P${index + 1}`,
        tab_key: String(p.id_pertanyaan),
        tab_label: `P${index + 1}`,
        jumlah_jawaban: jawaban.length,
        jawaban,
        statistik,
      };
    }));

    return res.json({
      data: result,
      meta: {
        total_pertanyaan: result.length,
      },
    });
  } catch (error: any) {
    return res.status(500).json({ message: 'Internal server error' });
  }
};

// ========== DASHBOARD SUMMARY ==========
export const getDashboardSummary = async (req: AuthRequest, res: Response) => {
  try {
    const [[{ totalAlumni }]] = await db.query<RowDataPacket[]>(
      'SELECT COUNT(*) as totalAlumni FROM alumni'
    ) as any;

    const [[{ totalSurvey }]] = await db.query<RowDataPacket[]>(
      'SELECT COUNT(*) as totalSurvey FROM survey'
    ) as any;

    const [[{ totalPengisi }]] = await db.query<RowDataPacket[]>(
      'SELECT COUNT(DISTINCT id_alumni) as totalPengisi FROM jawabansurvey'
    ) as any;

    const [[{ loginHariIni }]] = await db.query<RowDataPacket[]>(
      `SELECT COUNT(*) as loginHariIni FROM log_sistem
       WHERE kategori = 'login' AND DATE(created_at) = CURDATE()`
    ) as any;

    const [[{ alumniAktif }]] = await db.query<RowDataPacket[]>(
      `SELECT COUNT(DISTINCT id_user) as alumniAktif FROM log_sistem
       WHERE role = 'alumni' AND kategori = 'login'
       AND created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)`
    ) as any;

    const belumIsi = totalAlumni - totalPengisi;

    const [[{ surveiAktif }]] = await db.query<RowDataPacket[]>(
      'SELECT COUNT(*) as surveiAktif FROM survey WHERE is_active = 1'
    ) as any;

    return res.json({
      totalAlumni,
      totalSurvey,
      totalPengisi,
      belumIsi: belumIsi < 0 ? 0 : belumIsi,
      loginHariIni,
      alumniAktif,
      surveiAktif,
    });
  } catch (error: any) {
    console.error('Dashboard summary error:', error.message);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

// ========== DASHBOARD CHART ==========
const normalizeSurveyCategory = (kategoriChart: unknown, questionTextRaw: unknown): string | null => {
  const category = String(kategoriChart ?? '').trim().toLowerCase().replace(/[-\s]+/g, '_');
  const questionText = String(questionTextRaw ?? '').trim().toLowerCase();

  if (
    category === 'provinsi_kedinasan' ||
    category === 'provinsi_sekolah_kedinasan' ||
    (questionText.includes('provinsi') &&
      (questionText.includes('kedinasan') ||
        questionText.includes('sekolah dinas') ||
        questionText.includes('ikatan dinas'))) ||
    questionText.includes('provinsi penempatan')
  ) {
    return 'provinsi_kedinasan';
  }

  if (
    category === 'provinsi_kuliah' ||
    category === 'provinsi_universitas' ||
    category === 'provinsi_kampus' ||
    category === 'provinsi_perguruan_tinggi' ||
    category === 'provinsi_pt' ||
    (questionText.includes('provinsi') &&
      (questionText.includes('kuliah') ||
        questionText.includes('universitas') ||
        questionText.includes('kampus') ||
        questionText.includes('perguruan tinggi') ||
        questionText.includes('pendidikan tinggi') ||
        questionText.includes('ptn') ||
        questionText.includes('pts')))
  ) {
    return 'provinsi_univ';
  }

  if (
    category === 'institusi_kedinasan' ||
    category === 'sekolah_kedinasan' ||
    category === 'kampus_kedinasan' ||
    category === 'instansi_kedinasan' ||
    category === 'kedinasan' ||
    (questionText.includes('kedinasan') &&
      (questionText.includes('institusi') ||
        questionText.includes('sekolah') ||
        questionText.includes('kampus') ||
        questionText.includes('instansi') ||
        questionText.includes('nama'))) ||
    questionText.includes('nama instansi/lembaga') ||
    questionText.includes('nama instansi')
  ) {
    return 'institusi_kedinasan';
  }

  if (
    category === 'jurusan_kedinasan' ||
    category === 'prodi_kedinasan' ||
    category === 'program_studi_kedinasan' ||
    (questionText.includes('kedinasan') &&
      (questionText.includes('jurusan') || questionText.includes('prodi') || questionText.includes('program studi'))) ||
    questionText.includes('bidang/divisi')
  ) {
    return 'jurusan_kedinasan';
  }

  if (
    category === 'jalur_kedinasan' ||
    category === 'jalur_masuk_kedinasan' ||
    (questionText.includes('kedinasan') &&
      questionText.includes('jalur'))
  ) {
    return 'jalur_kedinasan';
  }

  if (
    category === 'tahun_masuk_kedinasan' ||
    (questionText.includes('tahun') &&
      questionText.includes('masuk') &&
      questionText.includes('kedinasan'))
  ) {
    return 'tahun_masuk_kedinasan';
  }

  if (
    category === 'status_kedinasan' ||
    (questionText.includes('status') && questionText.includes('kedinasan')) ||
    questionText.includes('pangkat/golongan')
  ) {
    return 'status_kedinasan';
  }

  if (
    category === 'jalur_penerimaan' ||
    category === 'jalur_seleksi' ||
    category === 'jalur_masuk' ||
    category === 'jalur_kuliah' ||
    category === 'jalur_masuk_kuliah' ||
    category === 'jalur_masuk_perguruan_tinggi' ||
    category === 'jalur_perguruan_tinggi' ||
    category === 'jalur_pt' ||
    (questionText.includes('jalur') &&
      (questionText.includes('masuk') ||
        questionText.includes('penerimaan') ||
        questionText.includes('diterima') ||
        questionText.includes('perguruan tinggi') ||
        questionText.includes('pendidikan tinggi') ||
        questionText.includes('snbp') ||
        questionText.includes('snbt') ||
        questionText.includes('mandiri')))
  ) {
    return 'jalur_penerimaan';
  }

  if (
    category === 'jenjang_kuliah' ||
    category === 'jenjang' ||
    (questionText.includes('jenjang') &&
      (questionText.includes('kuliah') ||
        questionText.includes('pendidikan') ||
        questionText.includes('s1') ||
        questionText.includes('d3') ||
        questionText.includes('s2')))
  ) {
    return 'jenjang_pendidikan';
  }

  if (
    category === 'tahun_perkiraan_lulus_kuliah' ||
    category === 'tahun_perkiraan_lulus' ||
    category === 'perkiraan_lulus_kuliah' ||
    (questionText.includes('tahun') &&
      questionText.includes('lulus') &&
      (questionText.includes('perkiraan') ||
        questionText.includes('estimasi') ||
        questionText.includes('kuliah')))
  ) {
    return 'tahun_lulus_kuliah';
  }

  if (
    category === 'tahun_masuk' ||
    category === 'tahun_masuk_kampus' ||
    (questionText.includes('tahun') &&
      questionText.includes('masuk') &&
      (questionText.includes('kuliah') ||
        questionText.includes('universitas') ||
        questionText.includes('kampus')))
  ) {
    return 'tahun_masuk_kuliah';
  }

  if (
    category === 'status_kerja' ||
    category === 'pekerjaan_status' ||
    (questionText.includes('status') &&
      (questionText.includes('pekerjaan') ||
        questionText.includes('kerja') ||
        questionText.includes('wirausaha') ||
        questionText.includes('belum bekerja')))
  ) {
    return 'status_pekerjaan';
  }

  if (
    category === 'perusahaan' ||
    category === 'tempat_bekerja' ||
    category === 'tempat_kerja' ||
    category === 'nama_perusahaan' ||
    category === 'instansi' ||
    (!questionText.includes('provinsi') && (questionText.includes('perusahaan') || questionText.includes('tempat bekerja') || questionText.includes('instansi')))
  ) {
    return 'perusahaan';
  }

  if (
    category === 'jabatan' ||
    category === 'posisi' ||
    category === 'pekerjaan' ||
    (questionText.includes('jabatan') || questionText.includes('posisi'))
  ) {
    return 'jabatan';
  }

  if (
    category === 'bidang_kerja' ||
    category === 'bidang_profesi' ||
    category === 'sektor_pekerjaan' ||
    category === 'industri_pekerjaan' ||
    (questionText.includes('bidang') &&
      (questionText.includes('pekerjaan') ||
        questionText.includes('kerja') ||
        questionText.includes('profesi') ||
        questionText.includes('industri')))
  ) {
    return 'bidang_pekerjaan';
  }

  if (
    category === 'waktu_dapat_kerja_pertama' ||
    category === 'waktu_mendapat_kerja_pertama' ||
    category === 'lama_mendapat_kerja_pertama' ||
    category === 'lama_tunggu_kerja_pertama' ||
    category === 'masa_tunggu_kerja' ||
    (questionText.includes('berapa lama') &&
      questionText.includes('pekerjaan') &&
      questionText.includes('pertama'))
  ) {
    return 'waktu_kerja_pertama';
  }

  if (
    category === 'provinsi_kerja' ||
    category === 'provinsi_tempat_kerja' ||
    (questionText.includes('provinsi') && (questionText.includes('kerja') || questionText.includes('perusahaan') || questionText.includes('bekerja')))
  ) {
    return 'provinsi_kerja';
  }

  return category || null;
};

export const getDashboardChartData = async (req: AuthRequest, res: Response) => {
  try {
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT
        p.id_pertanyaan,
        p.teks_pertanyaan,
        p.tipe_pertanyaan,
        p.kategori_chart,
        j.jawaban,
        j.id_alumni,
        a.tahun_lulus
       FROM jawabansurvey j
       JOIN pertanyaansurvey p ON j.id_pertanyaan = p.id_pertanyaan
       JOIN alumni a ON j.id_alumni = a.id_alumni
       WHERE j.jawaban IS NOT NULL
         AND j.jawaban != ''`
    );

    const countBy = (data: any[]) => {
      const map: Record<string, { label: string; value: number }> = {};
      data.forEach((row) => {
        const normalizedValue = normalizeFreeTextAnswer(row.jawaban);
        const key = buildAnswerAggregationKey(normalizedValue);
        if (!key) return;

        if (!map[key]) {
          map[key] = {
            label: formatAnswerDisplayLabel(normalizedValue),
            value: 0,
          };
        }

        map[key].value += 1;
      });
      return Object.values(map)
        .sort((a, b) => b.value - a.value);
    };

    const grouped: Record<string, any[]> = {};
    (rows as any[]).forEach((row) => {
      const kategori = normalizeSurveyCategory(row.kategori_chart, row.teks_pertanyaan);
      if (!kategori) {
        return;
      }

      if (!grouped[kategori]) {
        grouped[kategori] = [];
      }
      grouped[kategori].push(row);
    });

    const tahunMap: Record<string, Set<string>> = {};
    (rows as any[]).forEach((row) => {
      const tahun = row.tahun_lulus?.toString();
      if (tahun) {
        if (!tahunMap[tahun]) {
          tahunMap[tahun] = new Set();
        }
        tahunMap[tahun].add(row.id_alumni);
      }
    });

    const trendData = Object.entries(tahunMap)
      .map(([tahun, alumniSet]) => ({ tahun, jumlah: alumniSet.size }))
      .sort((a, b) => a.tahun.localeCompare(b.tahun));

    const [[{ totalAlumniProfil }]] = await db.query<RowDataPacket[]>(
      `SELECT COUNT(*) as totalAlumniProfil FROM alumni
       WHERE no_telp IS NOT NULL AND no_telp != ''
         AND alamat IS NOT NULL AND alamat != ''`
    ) as any;

    const [[{ totalRespondenSurvei }]] = await db.query<RowDataPacket[]>(
      'SELECT COUNT(DISTINCT id_alumni) as totalRespondenSurvei FROM jawabansurvey'
    ) as any;

    return res.json({
      statusAlumni: countBy(grouped['status_alumni'] || []),
      statusPendidikan: countBy(grouped['status_pendidikan'] || []),
      aktivitasSekarang: countBy(grouped['aktivitas_sekarang'] || grouped['status_alumni'] || []),
      universitasTujuan: countBy(grouped['universitas'] || []).slice(0, 8),
      kedinasanTujuan: countBy(grouped['institusi_kedinasan'] || []).slice(0, 8),
      provinsiUniversitas: countBy(grouped['provinsi_univ'] || []),
      provinsiKedinasan: countBy(grouped['provinsi_kedinasan'] || []),
      jalurPenerimaan: countBy(grouped['jalur_penerimaan'] || []),
      jurusan: countBy(grouped['jurusan'] || []).slice(0, 8),
      provinsiKerja: countBy(grouped['provinsi_kerja'] || []),
      perusahaan: countBy(grouped['perusahaan'] || []).slice(0, 8),
      jabatan: countBy(grouped['jabatan'] || []).slice(0, 8),
      kategoriData: Object.fromEntries(
        Object.entries(grouped).map(([kategori, data]) => [kategori, countBy(data)])
      ),
      trendData,
      totalAlumniProfil,
      totalRespondenSurvei,
      availableKategori: Object.keys(grouped),
    });
  } catch (error: any) {
    console.error('Chart data error:', error.message);
    return res.status(500).json({ message: 'Internal server error' });
  }
};
