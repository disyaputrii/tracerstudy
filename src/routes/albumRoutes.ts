import { NextFunction, Request, Response, Router } from 'express';
import multer from 'multer';
import {
  getAllFoto,
  getMyFoto,
  getFeaturedFoto,
  uploadFoto,
  uploadAlbum,
  patchFoto,
  deleteFoto,
} from '../controllers/albumController';
import { authenticateToken, isAdmin } from '../middleware/auth';

const router = Router();

/**
 * PERBAIKAN: field "foto" wajib ada di posisi pertama
 * karena frontend kirim formData.append("foto", file)
 */
const uploadAlbumFoto = uploadAlbum.fields([
  { name: 'foto',     maxCount: 1 },   // ← field utama dari AlumniAlbum.tsx
  { name: 'foto_url', maxCount: 1 },
  { name: 'image',    maxCount: 1 },
  { name: 'file',     maxCount: 1 },
  { name: 'photo',    maxCount: 1 },
  { name: 'picture',  maxCount: 1 },
  { name: 'gambar',   maxCount: 1 },
]);

const handleAlbumUpload = (req: Request, res: Response, next: NextFunction) => {
  uploadAlbumFoto(req, res, (error) => {
    if (!error) return next();

    if (error instanceof multer.MulterError) {
      const messages: Record<string, string> = {
        LIMIT_FILE_SIZE:       'Ukuran foto maksimal 5MB',
        LIMIT_UNEXPECTED_FILE: 'Field tidak dikenal. Gunakan: foto, image, file, photo, picture, atau gambar.',
      };
      return res.status(400).json({
        message: messages[error.code] || error.message,
        code: error.code,
      });
    }

    return res.status(400).json({ message: error.message || 'Gagal memproses upload foto' });
  });
};

// ─── Routes ───────────────────────────────────────────────────────────────────
// PENTING: urutan route sangat berpengaruh di Express.
// Route statis (/me, /featured, /public) HARUS didaftarkan sebelum /:id
// agar Express tidak menganggap "me" sebagai nilai param :id.

// Public — tidak butuh login
router.get('/featured', getFeaturedFoto);
router.get('/public',   getFeaturedFoto);

// Alumni — harus login, bisa upload dan lihat foto sendiri
router.get('/me',      authenticateToken, getMyFoto);
router.post('/',       authenticateToken, handleAlbumUpload, uploadFoto);
router.post('/upload', authenticateToken, handleAlbumUpload, uploadFoto);

// Admin — kurasi (approve, reject, featured, delete)
router.get('/',        authenticateToken, isAdmin, getAllFoto);
router.patch('/:id',   authenticateToken, isAdmin, patchFoto);
router.delete('/:id',  authenticateToken, deleteFoto);   // alumni bisa hapus milik sendiri

export default router;