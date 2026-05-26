import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import db from '../config/database';
import { RowDataPacket, ResultSetHeader } from 'mysql2';
import multer from 'multer';
import path from 'path';
import fs from 'fs';

// ─── Multer storage ───────────────────────────────────────────────────────────
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    const dir = 'uploads/album';
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `ALB${Date.now()}${ext}`);
  },
});

export const uploadAlbum = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('File harus berupa gambar'));
  },
});

// ─── Helpers ──────────────────────────────────────────────────────────────────
const normalizeBoolean = (value: unknown) => {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value === 1;
  const s = String(value ?? '').trim().toLowerCase();
  return ['1', 'true', 'yes', 'ya', 'on'].includes(s);
};

/**
 * PERBAIKAN UTAMA: ambil file dari req.files (karena route pakai .fields())
 * Frontend kirim field "foto", jadi kita cek req.files?.foto dulu.
 * Fallback ke semua field name lain agar tetap fleksibel.
 */
const getUploadedAlbumFile = (req: AuthRequest): Express.Multer.File | null => {
  // Kalau route pakai .single() — req.file langsung ada
  if (req.file) return req.file;

  // Kalau route pakai .fields() — file masuk ke req.files sebagai object
  const files = req.files as Record<string, Express.Multer.File[]> | undefined;
  if (!files) return null;

  // Cek semua kemungkinan field name yang bisa dikirim frontend
  const fieldNames = ['foto', 'foto_url', 'image', 'file', 'photo', 'picture', 'gambar'];
  for (const field of fieldNames) {
    if (files[field]?.[0]) return files[field][0];
  }

  // Fallback: ambil file pertama dari field manapun
  const firstField = Object.values(files).find((arr) => arr?.[0]);
  return firstField?.[0] ?? null;
};

const withPublicFotoUrl = (req: AuthRequest, row: RowDataPacket) => {
  const fotoUrl = String(row.foto_url || '');
  const publicFotoUrl = fotoUrl.startsWith('http')
    ? fotoUrl
    : `${req.protocol}://${req.get('host')}${fotoUrl}`;
  return {
    ...row,
    is_featured: row.is_featured === 1 || row.is_featured === true,
    foto_url: fotoUrl,
    public_foto_url: fotoUrl ? publicFotoUrl : null,
  };
};

const jsonData = (res: Response, data: unknown, extra: Record<string, unknown> = {}) =>
  res.json({ ...extra, data });

const getAlumniIdentity = async (idAlumni?: string) => {
  if (!idAlumni) return null;
  const [rows] = await db.query<RowDataPacket[]>(
    'SELECT nama, angkatan FROM alumni WHERE id_alumni = ? LIMIT 1',
    [idAlumni]
  );
  return rows[0] || null;
};

// ─── Controllers ──────────────────────────────────────────────────────────────

export const getAllFoto = async (req: AuthRequest, res: Response) => {
  try {
    const [rows] = await db.query<RowDataPacket[]>(
      'SELECT * FROM album_foto ORDER BY created_at DESC'
    );
    return jsonData(res, rows.map((row) => withPublicFotoUrl(req, row)));
  } catch (error: any) {
    console.error(error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const getMyFoto = async (req: AuthRequest, res: Response) => {
  try {
    const idAlumni = req.user?.id;
    const [rows] = await db.query<RowDataPacket[]>(
      'SELECT * FROM album_foto WHERE id_alumni = ? ORDER BY created_at DESC',
      [idAlumni]
    );
    return jsonData(res, rows.map((row) => withPublicFotoUrl(req, row)));
  } catch (error: any) {
    console.error(error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const getFeaturedFoto = async (req: AuthRequest, res: Response) => {
  try {
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT id_foto, id_alumni, nama_alumni, angkatan, judul, caption,
              foto_url, status, is_featured, created_at, updated_at
       FROM album_foto
       WHERE status = 'approved' AND is_featured = 1
       ORDER BY updated_at DESC
       LIMIT 30`
    );
    return jsonData(res, rows.map((row) => withPublicFotoUrl(req, row)));
  } catch (error: any) {
    console.error(error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const uploadFoto = async (req: AuthRequest, res: Response) => {
  try {
    const idAlumni = req.user?.id;

    // ── Validasi auth ───────────────────────────────────────────────────────
    if (!idAlumni) {
      return res.status(401).json({ message: 'User tidak terautentikasi' });
    }

    // PERBAIKAN: hapus role check yang terlalu ketat.
    // Role check sudah cukup dilakukan di middleware route (authenticateToken).
    // Kalau ingin tetap membatasi hanya alumni, uncomment baris di bawah:
    //
    // if (req.user?.role !== 'alumni') {
    //   return res.status(403).json({ message: 'Upload album hanya untuk alumni' });
    // }

    // ── Ambil file ──────────────────────────────────────────────────────────
    const uploadedFile = getUploadedAlbumFile(req);
    const fotoUrlFromBody = req.body.foto_url || req.body.fotoUrl || req.body.image_url;

    if (!uploadedFile && !fotoUrlFromBody) {
      return res.status(400).json({ message: 'File foto wajib diupload' });
    }

    // ── Data form ───────────────────────────────────────────────────────────
    const judul         = String(req.body.judul || req.body.title || '').trim();
    const caption       = String(req.body.caption || '').trim();
    const angkatanInput = req.body.angkatan || req.body.Angkatan;

    const alumni      = await getAlumniIdentity(idAlumni);
    const namaAlumni  = req.body.nama_alumni || alumni?.nama || req.user?.username || 'Alumni SMASPTA';
    const angkatan    = angkatanInput || alumni?.angkatan || null;
    const idFoto      = `ALB${Date.now()}`;
    const fotoUrl     = uploadedFile
      ? `/uploads/album/${uploadedFile.filename}`
      : String(fotoUrlFromBody).trim();

    // ── Insert DB ───────────────────────────────────────────────────────────
    await db.query<ResultSetHeader>(
      `INSERT INTO album_foto
         (id_foto, id_alumni, nama_alumni, angkatan, judul, caption, foto_url, status, is_featured)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', 0)`,
      [idFoto, idAlumni, namaAlumni, angkatan, judul || 'Kenangan Alumni', caption || null, fotoUrl]
    );

    const [newFoto] = await db.query<RowDataPacket[]>(
      'SELECT * FROM album_foto WHERE id_foto = ? LIMIT 1',
      [idFoto]
    );

    const data = withPublicFotoUrl(req, newFoto[0]);
    return res.status(201).json({ message: 'Foto berhasil diupload', data, ...data });
  } catch (error: any) {
    console.error(error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const patchFoto = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const updates: string[] = [];
    const values: unknown[]  = [];

    if (req.body.status !== undefined) {
      const status = String(req.body.status).trim();
      if (!['pending', 'approved', 'rejected'].includes(status)) {
        return res.status(400).json({ message: 'Status harus pending, approved, atau rejected' });
      }
      updates.push('status = ?');
      values.push(status);
    }

    const featuredInput = req.body.is_featured ?? req.body.isFeatured;
    if (featuredInput !== undefined) {
      updates.push('is_featured = ?');
      values.push(normalizeBoolean(featuredInput) ? 1 : 0);
    }

    if (req.body.judul !== undefined || req.body.title !== undefined) {
      updates.push('judul = ?');
      values.push(String(req.body.judul || req.body.title || '').trim() || null);
    }

    if (req.body.caption !== undefined) {
      updates.push('caption = ?');
      values.push(String(req.body.caption || '').trim() || null);
    }

    if (updates.length === 0) {
      return res.status(400).json({ message: 'Tidak ada field yang diupdate' });
    }

    values.push(id);
    const [result] = await db.query<ResultSetHeader>(
      `UPDATE album_foto SET ${updates.join(', ')}, updated_at = NOW() WHERE id_foto = ?`,
      values
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Foto tidak ditemukan' });
    }

    const [rows] = await db.query<RowDataPacket[]>(
      'SELECT * FROM album_foto WHERE id_foto = ? LIMIT 1',
      [id]
    );
    const data = withPublicFotoUrl(req, rows[0]);
    return res.json({ message: 'Foto berhasil diperbarui', data, ...data });
  } catch (error: any) {
    console.error(error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const deleteFoto = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const [rows] = await db.query<RowDataPacket[]>(
      'SELECT id_alumni, foto_url FROM album_foto WHERE id_foto = ? LIMIT 1',
      [id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ message: 'Foto tidak ditemukan' });
    }

    const isOwner = req.user?.role === 'alumni' && rows[0].id_alumni === req.user.id;
    const isAdmin = req.user?.role === 'admin' || req.user?.role === 'superadmin';
    if (!isOwner && !isAdmin) {
      return res.status(403).json({ message: 'Access denied' });
    }

    const fotoUrl = String(rows[0].foto_url || '');
    if (fotoUrl.startsWith('/uploads/album/')) {
      const fileName = path.basename(fotoUrl);
      const filePath = path.join(process.cwd(), 'uploads/album', fileName);
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    }

    await db.query<ResultSetHeader>('DELETE FROM album_foto WHERE id_foto = ?', [id]);
    return res.json({ message: 'Foto berhasil dihapus' });
  } catch (error: any) {
    console.error(error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};