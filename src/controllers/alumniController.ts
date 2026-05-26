import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import db from '../config/database';
import bcrypt from 'bcryptjs';
import { RowDataPacket, ResultSetHeader } from 'mysql2';
import multer from 'multer';
import { createLog } from './logController';
import path from 'path';
import fs from 'fs';

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = 'uploads/foto_profil';
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `${req.params.id}_${Date.now()}${ext}`);
  }
});

export const upload = multer({
  storage,
  limits: { fileSize: 2 * 1024 * 1024 }, // Batasi maksimal 2MB
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Format file tidak didukung! Harus berupa gambar (JPG/PNG).'));
    }
  }
});

const STATUS_SURVEY_FILTER = `
  (
    p.kategori_chart = 'status_alumni'
    OR p.kategori_chart = 'aktivitas_sekarang'
    OR LOWER(TRIM(p.teks_pertanyaan)) = 'status'
    OR LOWER(TRIM(p.teks_pertanyaan)) = 'status alumni'
    OR LOWER(TRIM(p.teks_pertanyaan)) = 'aktivitas sekarang'
    OR LOWER(TRIM(p.teks_pertanyaan)) = 'aktivitas saat ini'
    OR LOWER(p.teks_pertanyaan) LIKE '%aktivitas sekarang%'
    OR LOWER(p.teks_pertanyaan) LIKE '%aktivitas saat ini%'
    OR LOWER(p.teks_pertanyaan) LIKE '%status alumni%'
  )
`;

type RiwayatKuliahInput = {
  jenjang?: string;
  jenjang_terakhir?: string;
  nama_kampus?: string;
  kampus_terakhir?: string;
  universitas?: string;
  kampus?: string;
  jurusan?: string;
  jurusan_terakhir?: string;
  tahun_masuk?: string | number | null;
  tahun_masuk_kuliah?: string | number | null;
  tahun_lulus?: string | number | null;
  tahun_lulus_kuliah?: string | number | null;
  status_pendidikan?: string | null;
};

const ALUMNI_SELECT_FIELDS = `
  id_alumni, nama, nisn, nis, foto_profil, tempat_lahir, tgl_lahir,
  jeniskelamin, alamat, agama, no_telp, tahun_lulus, angkatan, kelas,
  email, username, created_at, jenjang_terakhir, kampus_terakhir,
  jurusan_terakhir, tahun_masuk_kuliah, tahun_lulus_kuliah, status_pendidikan
`;

const LATEST_STATUS_ORDER = `
  CAST(SUBSTRING(j.id_jawaban, 4, 13) AS UNSIGNED) DESC,
  s.tanggal_pembuatan DESC,
  j.id_jawaban DESC
`;

const getLatestSurveyStatusByAlumniId = async (idAlumni: string) => {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT j.jawaban
     FROM jawabansurvey j
     JOIN pertanyaansurvey p ON j.id_pertanyaan = p.id_pertanyaan
     JOIN survey s ON j.id_survey = s.id_survey
     WHERE j.id_alumni = ?
       AND ${STATUS_SURVEY_FILTER}
       AND j.jawaban IS NOT NULL
       AND TRIM(j.jawaban) != ''
     ORDER BY ${LATEST_STATUS_ORDER}
     LIMIT 1`,
    [idAlumni]
  );

  return rows[0]?.jawaban ? String(rows[0].jawaban).trim() : null;
};

const getLatestSurveyStatusMap = async (idAlumniList: string[]) => {
  if (idAlumniList.length === 0) {
    return new Map<string, string>();
  }

  const placeholders = idAlumniList.map(() => '?').join(', ');
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT j.id_alumni, j.jawaban
     FROM jawabansurvey j
     JOIN pertanyaansurvey p ON j.id_pertanyaan = p.id_pertanyaan
     JOIN survey s ON j.id_survey = s.id_survey
     WHERE j.id_alumni IN (${placeholders})
       AND ${STATUS_SURVEY_FILTER}
       AND j.jawaban IS NOT NULL
       AND TRIM(j.jawaban) != ''
     ORDER BY j.id_alumni ASC, ${LATEST_STATUS_ORDER}`,
    idAlumniList
  );

  const statusMap = new Map<string, string>();
  for (const row of rows) {
    if (!statusMap.has(row.id_alumni)) {
      statusMap.set(row.id_alumni, String(row.jawaban).trim());
    }
  }

  return statusMap;
};

const normalizeYear = (value: unknown) => {
  if (value === null || value === undefined || value === '') {
    return null;
  }

  const year = String(value).trim();
  return /^\d{4}$/.test(year) ? year : null;
};

const normalizeRiwayatKuliah = (item: RiwayatKuliahInput) => {
  const jenjang = String(item.jenjang_terakhir || item.jenjang || '').trim().toUpperCase();
  const namaKampus = String(item.kampus_terakhir || item.nama_kampus || item.universitas || item.kampus || '').trim();
  const jurusan = item.jurusan_terakhir || item.jurusan ? String(item.jurusan_terakhir || item.jurusan).trim() : null;
  const tahunMasuk = normalizeYear(item.tahun_masuk_kuliah ?? item.tahun_masuk);
  const tahunLulus = normalizeYear(item.tahun_lulus_kuliah ?? item.tahun_lulus);
  const statusPendidikan = item.status_pendidikan ? String(item.status_pendidikan).trim() : null;

  if (!jenjang && !namaKampus && !jurusan && !tahunMasuk && !tahunLulus && !statusPendidikan) {
    return null;
  }

  return {
    jenjang,
    jenjang_terakhir: jenjang,
    nama_kampus: namaKampus,
    kampus_terakhir: namaKampus,
    kampus: namaKampus,
    jurusan,
    jurusan_terakhir: jurusan,
    tahun_masuk: tahunMasuk,
    tahun_masuk_kuliah: tahunMasuk,
    tahun_lulus: tahunLulus,
    tahun_lulus_kuliah: tahunLulus,
    status_pendidikan: statusPendidikan,
  };
};

const formatRiwayatKuliahFromAlumni = (alumni: RowDataPacket) => {
  const riwayat = normalizeRiwayatKuliah({
    jenjang_terakhir: alumni.jenjang_terakhir,
    kampus_terakhir: alumni.kampus_terakhir,
    jurusan_terakhir: alumni.jurusan_terakhir,
    tahun_masuk_kuliah: alumni.tahun_masuk_kuliah,
    tahun_lulus_kuliah: alumni.tahun_lulus_kuliah,
    status_pendidikan: alumni.status_pendidikan,
  });

  return riwayat ? [riwayat] : [];
};

const pickRiwayatKuliahForUpdate = (body: any) => {
  const riwayatRaw = body.riwayat_kuliah;
  const riwayatList = Array.isArray(riwayatRaw) ? riwayatRaw : riwayatRaw ? [riwayatRaw] : [];
  const normalizedList = riwayatList
    .map((item) => normalizeRiwayatKuliah(item as RiwayatKuliahInput))
    .filter((item): item is NonNullable<ReturnType<typeof normalizeRiwayatKuliah>> => item !== null);

  const fromRiwayat = normalizedList[normalizedList.length - 1];
  const fromDirectFields = normalizeRiwayatKuliah({
    jenjang_terakhir: body.jenjang_terakhir,
    kampus_terakhir: body.kampus_terakhir,
    jurusan_terakhir: body.jurusan_terakhir,
    tahun_masuk_kuliah: body.tahun_masuk_kuliah,
    tahun_lulus_kuliah: body.tahun_lulus_kuliah,
    status_pendidikan: body.status_pendidikan,
  });

  return fromRiwayat || fromDirectFields || null;
};

const hasOwn = (source: Record<string, unknown>, key: string) =>
  Object.prototype.hasOwnProperty.call(source, key);

const pushUpdateField = (
  assignments: string[],
  values: unknown[],
  body: Record<string, unknown>,
  key: string,
  column = key
) => {
  if (hasOwn(body, key)) {
    const value = body[key];
    assignments.push(`${column} = ?`);
    values.push(value === undefined || value === '' ? null : value);
  }
};

const getUploadedProfileFile = (req: AuthRequest) => {
  if (req.file) {
    return req.file;
  }

  const files = req.files as
    | Express.Multer.File[]
    | Record<string, Express.Multer.File[]>
    | undefined;

  if (Array.isArray(files)) {
    return files[0];
  }

  return files?.foto?.[0] || files?.foto_profil?.[0] || files?.file?.[0] || null;
};

const getLatestSurveyAnswersMap = async (idAlumniList: string[], kategoriList: string[]) => {
  if (idAlumniList.length === 0 || kategoriList.length === 0) {
    return new Map<string, Record<string, string>>();
  }

  const alumniPlaceholders = idAlumniList.map(() => '?').join(', ');
  const kategoriPlaceholders = kategoriList.map(() => '?').join(', ');
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT
       j.id_alumni,
       CASE
         WHEN p.kategori_chart IN (${kategoriPlaceholders}) THEN p.kategori_chart
         WHEN (LOWER(p.teks_pertanyaan) LIKE '%perusahaan%' OR LOWER(p.teks_pertanyaan) LIKE '%tempat kerja%' OR LOWER(p.teks_pertanyaan) LIKE '%tempat bekerja%') AND LOWER(p.teks_pertanyaan) NOT LIKE '%provinsi%' THEN 'perusahaan'
         WHEN LOWER(p.teks_pertanyaan) LIKE '%jabatan%' OR LOWER(p.teks_pertanyaan) LIKE '%posisi%' THEN 'jabatan'
         WHEN LOWER(p.teks_pertanyaan) LIKE '%provinsi%kerja%' OR LOWER(p.teks_pertanyaan) LIKE '%provinsi%bekerja%' OR LOWER(p.teks_pertanyaan) LIKE '%lokasi%kerja%' THEN 'provinsi_kerja'
         WHEN LOWER(p.teks_pertanyaan) LIKE '%aktivitas sekarang%' OR LOWER(p.teks_pertanyaan) LIKE '%aktivitas saat ini%' THEN 'aktivitas_sekarang'
         WHEN LOWER(p.teks_pertanyaan) LIKE '%status alumni%' THEN 'status_alumni'
         ELSE p.kategori_chart
       END AS kategori_chart,
       j.jawaban
     FROM jawabansurvey j
     JOIN pertanyaansurvey p ON j.id_pertanyaan = p.id_pertanyaan
     JOIN survey s ON j.id_survey = s.id_survey
     WHERE j.id_alumni IN (${alumniPlaceholders})
       AND (
         p.kategori_chart IN (${kategoriPlaceholders})
         OR (LOWER(p.teks_pertanyaan) LIKE '%perusahaan%' AND LOWER(p.teks_pertanyaan) NOT LIKE '%provinsi%')
         OR (LOWER(p.teks_pertanyaan) LIKE '%tempat kerja%' AND LOWER(p.teks_pertanyaan) NOT LIKE '%provinsi%')
         OR (LOWER(p.teks_pertanyaan) LIKE '%tempat bekerja%' AND LOWER(p.teks_pertanyaan) NOT LIKE '%provinsi%')
         OR LOWER(p.teks_pertanyaan) LIKE '%jabatan%'
         OR LOWER(p.teks_pertanyaan) LIKE '%posisi%'
         OR LOWER(p.teks_pertanyaan) LIKE '%provinsi%kerja%'
         OR LOWER(p.teks_pertanyaan) LIKE '%provinsi%bekerja%'
         OR LOWER(p.teks_pertanyaan) LIKE '%lokasi%kerja%'
         OR LOWER(p.teks_pertanyaan) LIKE '%aktivitas sekarang%'
         OR LOWER(p.teks_pertanyaan) LIKE '%aktivitas saat ini%'
         OR LOWER(p.teks_pertanyaan) LIKE '%status alumni%'
       )
       AND j.jawaban IS NOT NULL
       AND TRIM(j.jawaban) != ''
     ORDER BY j.id_alumni ASC, p.kategori_chart ASC, ${LATEST_STATUS_ORDER}`,
    [...kategoriList, ...idAlumniList, ...kategoriList]
  );

  const resultMap = new Map<string, Record<string, string>>();
  for (const row of rows) {
    const idAlumni = String(row.id_alumni);
    const kategori = String(row.kategori_chart);
    if (!resultMap.has(idAlumni)) {
      resultMap.set(idAlumni, {});
    }

    const current = resultMap.get(idAlumni);
    if (current && !current[kategori]) {
      current[kategori] = String(row.jawaban).trim();
    }
  }

  return resultMap;
};

const buildPekerjaanFromSurvey = (surveyAnswers: Record<string, string> = {}) => ({
  perusahaan: surveyAnswers.perusahaan || null,
  jabatan: surveyAnswers.jabatan || null,
  provinsi_kerja: surveyAnswers.provinsi_kerja || null,
  status: surveyAnswers.aktivitas_sekarang || surveyAnswers.status_alumni || null,
});

const formatAlumniResponse = (
  alumni: RowDataPacket,
  aktivitasSekarang: string | null,
  surveyAnswers: Record<string, string> = {}
) => {
  const mergedSurveyAnswers = {
    ...surveyAnswers,
    aktivitas_sekarang: aktivitasSekarang || surveyAnswers.aktivitas_sekarang,
  };
  const riwayatKuliah = formatRiwayatKuliahFromAlumni(alumni);
  const kuliahTerakhir = riwayatKuliah[0] || null;
  const pekerjaan = buildPekerjaanFromSurvey(mergedSurveyAnswers);

  return {
    ...alumni,
    status: aktivitasSekarang,
    aktivitas_sekarang: aktivitasSekarang,
    riwayat_kuliah: riwayatKuliah,
    riwayatKuliah,
    kuliah_terakhir: kuliahTerakhir,
    kuliahTerakhir,
    pekerjaan,
    pekerjaan_terakhir: pekerjaan,
    pekerjaanTerakhir: pekerjaan,
  };
};

export const updateFotoProfil = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const uploadedFile = getUploadedProfileFile(req);
    if (!uploadedFile) return res.status(400).json({ message: "File tidak ada" });

    const [rows] = await db.query<RowDataPacket[]>(
      "SELECT foto_profil FROM Alumni WHERE id_alumni = ?", [id]
    );
    if (rows.length > 0 && rows[0].foto_profil) {
      const fotoProfil = String(rows[0].foto_profil);
      if (fotoProfil.startsWith('/uploads/foto_profil/')) {
        const fileName = path.basename(fotoProfil);
        const oldPath = path.join(process.cwd(), 'uploads/foto_profil', fileName);
        if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
      }
    }

    const foto_profil = `/uploads/foto_profil/${uploadedFile.filename}`;
    const foto_url = `${req.protocol}://${req.get('host')}${foto_profil}`;
    await db.query(
      "UPDATE Alumni SET foto_profil = ? WHERE id_alumni = ?",
      [foto_profil, id]
    );

    res.json({ message: "Foto berhasil diupdate", foto_profil, foto_url, data: { foto_profil, foto_url } });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Gagal update foto" });
  }
};

// ── hapus "status" dari SELECT ──────────────────────────────────────────────
export const getAllAlumni = async (req: AuthRequest, res: Response) => {
  try {
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT ${ALUMNI_SELECT_FIELDS} FROM Alumni`
    );

    const idAlumniList = rows.map((row) => String(row.id_alumni));
    const statusMap = await getLatestSurveyStatusMap(idAlumniList);
    const surveyAnswersMap = await getLatestSurveyAnswersMap(idAlumniList, [
      'aktivitas_sekarang',
      'status_alumni',
      'perusahaan',
      'jabatan',
      'provinsi_kerja',
    ]);
    const data = rows.map((row) =>
      formatAlumniResponse(
        row,
        statusMap.get(String(row.id_alumni)) || row.status_pendidikan || null,
        surveyAnswersMap.get(String(row.id_alumni)) || {}
      )
    );

    res.json({ data });
  } catch (error) {
    console.error('Get alumni error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

export const getAlumniById = async (req: AuthRequest, res: Response) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT ${ALUMNI_SELECT_FIELDS} FROM Alumni WHERE id_alumni = ?`,
      [id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ message: 'Alumni not found' });
    }

    const surveyStatus = await getLatestSurveyStatusByAlumniId(id);
    const surveyAnswersMap = await getLatestSurveyAnswersMap([id], [
      'aktivitas_sekarang',
      'status_alumni',
      'perusahaan',
      'jabatan',
      'provinsi_kerja',
    ]);
    res.json({
      data: formatAlumniResponse(
        rows[0],
        surveyStatus || rows[0].status_pendidikan || null,
        surveyAnswersMap.get(id) || {}
      ),
    });
  } catch (error) {
    console.error('Get alumni error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

export const createAlumni = async (req: AuthRequest, res: Response) => {
  try {
    const {
      nama, nisn, nis, tempat_lahir, tgl_lahir, jeniskelamin,
      alamat, agama, no_telp, tahun_lulus, angkatan, kelas, email,
      username, password
    } = req.body;
    const riwayatKuliah = pickRiwayatKuliahForUpdate(req.body);
    const actorId = req.user?.id;
    const actorRole = req.user?.role;

    if (!actorId || !actorRole) {
      return res.status(401).json({ message: 'User tidak terautentikasi' });
    }

    if (!nama) {
      return res.status(400).json({ message: 'Nama wajib diisi' });
    }
    if (!nisn) {
      return res.status(400).json({ message: 'NISN wajib diisi (digunakan sebagai username & password)' });
    }

    // username & password otomatis dari NISN jika tidak dikirim
    const finalUsername = username || nisn;
    const finalPassword = password || nisn;

    // cek duplikat username
    const [existingUsername] = await db.query<RowDataPacket[]>(
      'SELECT id_alumni FROM Alumni WHERE username = ?',
      [finalUsername]
    );
    if (existingUsername.length > 0) {
      return res.status(400).json({ message: `Username "${finalUsername}" sudah digunakan` });
    }

    // cek duplikat NISN
    const [existingNisn] = await db.query<RowDataPacket[]>(
      'SELECT id_alumni FROM Alumni WHERE nisn = ?',
      [nisn]
    );
    if (existingNisn.length > 0) {
      return res.status(400).json({ message: `NISN "${nisn}" sudah terdaftar` });
    }

    const hashedPassword = await bcrypt.hash(finalPassword, 10);
    const id_alumni = `ALU${Date.now()}`;

    // ── hapus "status" dari INSERT ──────────────────────────────────────────
    await db.query(
      `INSERT INTO Alumni 
        (id_alumni, nama, nisn, nis, tempat_lahir, tgl_lahir, jeniskelamin,
         alamat, agama, no_telp, tahun_lulus, angkatan, kelas, email,
         username, password, jenjang_terakhir, kampus_terakhir, jurusan_terakhir,
         tahun_masuk_kuliah, tahun_lulus_kuliah, status_pendidikan) 
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id_alumni,
        nama,
        nisn || null,
        nis || null,
        tempat_lahir || null,
        tgl_lahir || null,
        jeniskelamin || null,
        alamat || null,
        agama || null,
        no_telp || null,
        tahun_lulus || null,
        angkatan || null,
        kelas || null,
        email || null,
        finalUsername,
        hashedPassword,
        riwayatKuliah?.jenjang_terakhir || null,
        riwayatKuliah?.kampus_terakhir || null,
        riwayatKuliah?.jurusan_terakhir || null,
        riwayatKuliah?.tahun_masuk_kuliah || null,
        riwayatKuliah?.tahun_lulus_kuliah || null,
        riwayatKuliah?.status_pendidikan || null,
      ]
    );

    await createLog(actorId, req.user?.username || '', actorRole, 'Menambah data alumni', 'tambah');

    res.status(201).json({
      message: 'Alumni berhasil ditambahkan',
      id: id_alumni,
      data: { id_alumni, username: finalUsername },
      username: finalUsername,
      info: 'Password otomatis diset dari NISN',
    });
  } catch (error: any) {
    console.error('Create alumni error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

export const updateAlumni = async (req: AuthRequest, res: Response) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const role = req.user?.role;
    const actorId = req.user?.id;
    const riwayatKuliah = pickRiwayatKuliahForUpdate(req.body);
    const body = req.body as Record<string, unknown>;

    if (!actorId || !role) {
      return res.status(401).json({ message: 'User tidak terautentikasi' });
    }

    const editableFields = role === 'admin' || role === 'superadmin'
      ? ['nama', 'nisn', 'nis', 'tempat_lahir', 'tgl_lahir', 'jeniskelamin', 'alamat', 'agama', 'no_telp', 'tahun_lulus', 'angkatan', 'kelas', 'email', 'username']
      : ['alamat', 'agama', 'no_telp', 'email'];

    const assignments: string[] = [];
    const values: unknown[] = [];

    editableFields.forEach((field) => pushUpdateField(assignments, values, body, field));

    if (riwayatKuliah) {
      assignments.push(
        'jenjang_terakhir = ?',
        'kampus_terakhir = ?',
        'jurusan_terakhir = ?',
        'tahun_masuk_kuliah = ?',
        'tahun_lulus_kuliah = ?',
        'status_pendidikan = ?'
      );
      values.push(
        riwayatKuliah.jenjang_terakhir || null,
        riwayatKuliah.kampus_terakhir || null,
        riwayatKuliah.jurusan_terakhir || null,
        riwayatKuliah.tahun_masuk_kuliah || null,
        riwayatKuliah.tahun_lulus_kuliah || null,
        riwayatKuliah.status_pendidikan || null
      );
    }

    if (assignments.length === 0) {
      return res.status(400).json({ message: 'Tidak ada data yang dikirim untuk diperbarui' });
    }

    values.push(id);
    const [result] = await db.query<ResultSetHeader>(
      `UPDATE Alumni SET ${assignments.join(', ')} WHERE id_alumni = ?`,
      values
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Alumni tidak ditemukan' });
    }

    if (role === 'admin' || role === 'superadmin') {
      await createLog(actorId, req.user?.username || '', role, 'Mengubah data alumni', 'ubah');
    } else {
      const [alumniRows] = await db.query<RowDataPacket[]>(
        'SELECT nama FROM Alumni WHERE id_alumni = ?',
        [id]
      );
      const nama = alumniRows[0]?.nama || '';
      await createLog(actorId, nama, role, 'Mengubah profil', 'ubah');
    }

    const [updatedRows] = await db.query<RowDataPacket[]>(
      `SELECT ${ALUMNI_SELECT_FIELDS} FROM Alumni WHERE id_alumni = ? LIMIT 1`,
      [id]
    );
    res.json({
      message: 'Alumni updated successfully',
      data: updatedRows[0] ? formatAlumniResponse(updatedRows[0], updatedRows[0].status_pendidikan || null) : null,
    });
  } catch (error: any) {
    console.error(error.message);
    res.status(500).json({ message: 'Internal server error' });
  }
};

export const addRiwayatKuliah = async (req: AuthRequest, res: Response) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const actorId = req.user?.id;
    const actorRole = req.user?.role;

    if (!actorId || !actorRole) {
      return res.status(401).json({ message: 'User tidak terautentikasi' });
    }

    const [alumniRows] = await db.query<RowDataPacket[]>(
      'SELECT id_alumni, nama FROM Alumni WHERE id_alumni = ? LIMIT 1',
      [id]
    );

    if (alumniRows.length === 0) {
      return res.status(404).json({ message: 'Alumni tidak ditemukan' });
    }

    const riwayatKuliah = pickRiwayatKuliahForUpdate(req.body.riwayat_kuliah ? req.body : { riwayat_kuliah: req.body });
    if (!riwayatKuliah) {
      return res.status(400).json({ message: 'Riwayat kuliah wajib berisi jenjang/kampus/jurusan atau field kuliah lainnya' });
    }

    await db.query<ResultSetHeader>(
      `UPDATE alumni SET
       jenjang_terakhir = COALESCE(?, jenjang_terakhir),
       kampus_terakhir = COALESCE(?, kampus_terakhir),
       jurusan_terakhir = COALESCE(?, jurusan_terakhir),
       tahun_masuk_kuliah = COALESCE(?, tahun_masuk_kuliah),
       tahun_lulus_kuliah = COALESCE(?, tahun_lulus_kuliah),
       status_pendidikan = COALESCE(?, status_pendidikan)
       WHERE id_alumni = ?`,
      [
        riwayatKuliah.jenjang_terakhir || null,
        riwayatKuliah.kampus_terakhir || null,
        riwayatKuliah.jurusan_terakhir || null,
        riwayatKuliah.tahun_masuk_kuliah || null,
        riwayatKuliah.tahun_lulus_kuliah || null,
        riwayatKuliah.status_pendidikan || null,
        id,
      ]
    );

    await createLog(actorId, req.user?.username || alumniRows[0].nama || '', actorRole, 'Menambah riwayat kuliah alumni', 'tambah');

    const [updatedRows] = await db.query<RowDataPacket[]>(
      `SELECT ${ALUMNI_SELECT_FIELDS} FROM Alumni WHERE id_alumni = ? LIMIT 1`,
      [id]
    );
    return res.status(201).json({
      message: 'Riwayat kuliah berhasil diperbarui',
      data: updatedRows[0] ? formatRiwayatKuliahFromAlumni(updatedRows[0]) : [],
    });
  } catch (error: any) {
    console.error('Add riwayat kuliah error:', error.message);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const resetPassword = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const password = req.body.password || req.body.newPassword || req.body.password_baru;
    const actorId = req.user?.id;
    const actorRole = req.user?.role;

    if (!actorId || !actorRole) {
      return res.status(401).json({ message: 'User tidak terautentikasi' });
    }

    if (!password) return res.status(400).json({ message: 'Password wajib diisi' });

    const hashed = await bcrypt.hash(password, 10);

    const [result] = await db.query<ResultSetHeader>(
      'UPDATE Alumni SET password = ? WHERE id_alumni = ?',
      [hashed, id]
    );

    if (result.affectedRows === 0)
      return res.status(404).json({ message: 'Alumni tidak ditemukan' });

    await createLog(actorId, req.user?.username || '', actorRole, 'Reset password alumni', 'password');

    res.json({ message: 'Password berhasil direset' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Gagal reset password' });
  }
};

export const updatePassword = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const oldPassword = req.body.oldPassword || req.body.currentPassword || req.body.password_lama;
    const newPassword = req.body.newPassword || req.body.password_baru || req.body.password;
    const actorId = req.user?.id;
    const actorRole = req.user?.role;

    if (!actorId || !actorRole) {
      return res.status(401).json({ message: 'User tidak terautentikasi' });
    }

    if (!oldPassword || !newPassword) {
      return res.status(400).json({ message: 'Password lama dan password baru wajib diisi' });
    }

    const [rows] = await db.query<RowDataPacket[]>(
      'SELECT password FROM Alumni WHERE id_alumni = ?', [id]
    );

    if (rows.length === 0) return res.status(404).json({ message: 'Alumni tidak ditemukan' });

    const currentPassword = rows[0].password;

    let isValid = false;
    if (currentPassword.startsWith('$2')) {
      isValid = await bcrypt.compare(oldPassword, currentPassword);
    } else {
      isValid = oldPassword === currentPassword;
    }

    if (!isValid) return res.status(400).json({ message: 'Password lama tidak sesuai' });

    const hashedNewPassword = await bcrypt.hash(newPassword, 10);

    await db.query(
      'UPDATE Alumni SET password = ? WHERE id_alumni = ?',
      [hashedNewPassword, id]
    );

    const [alumniRows] = await db.query<RowDataPacket[]>(
      'SELECT nama FROM Alumni WHERE id_alumni = ?',
      [id]
    );
    const nama = alumniRows[0]?.nama || '';
    await createLog(actorId, nama, actorRole, 'Mengganti password', 'password');

    res.json({ message: 'Password berhasil diubah' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Gagal mengubah password' });
  }
};

export const deleteAlumni = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const actorId = req.user?.id;
    const actorRole = req.user?.role;

    if (!actorId || !actorRole) {
      return res.status(401).json({ message: 'User tidak terautentikasi' });
    }

    const [result] = await db.query<ResultSetHeader>(
      'DELETE FROM Alumni WHERE id_alumni = ?',
      [id]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Alumni not found' });
    }

    await createLog(actorId, req.user?.username || '', actorRole, 'Menghapus data alumni', 'hapus');

    res.json({ message: 'Alumni deleted successfully' });
  } catch (error) {
    console.error('Delete alumni error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};
