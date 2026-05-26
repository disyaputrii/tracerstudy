import express, { Request, Response, NextFunction } from 'express';
import multer from 'multer';
import {
  getAllAlumni,
  getAlumniById,
  createAlumni,
  updateAlumni,
  deleteAlumni,
  updatePassword,
  resetPassword,
  addRiwayatKuliah
} from '../controllers/alumniController';

import { authenticateToken, isAdmin, AuthRequest } from '../middleware/auth';
import { upload, updateFotoProfil } from '../controllers/alumniController';

const router = express.Router();

const allowSelfOrAdmin = (req: AuthRequest, res: Response, next: NextFunction) => {
  const user = req.user;

  if (!user) return res.status(401).json({ message: 'Unauthorized' });

  if (user.role === 'admin' || user.role === 'superadmin') return next();
  if (user.role === 'alumni' && user.id === req.params.id) return next();

  return res.status(403).json({ message: 'Access denied' });
};

const useAuthenticatedAlumniId = (req: AuthRequest, res: Response, next: NextFunction) => {
  if (!req.user) return res.status(401).json({ message: 'Unauthorized' });
  req.params.id = req.user.id;
  next();
};

const uploadFields = upload.fields([
  { name: 'foto', maxCount: 1 },
  { name: 'foto_profil', maxCount: 1 },
  { name: 'file', maxCount: 1 },
]);

const uploadFotoProfil = (req: Request, res: Response, next: NextFunction) => {
  uploadFields(req, res, (error) => {
    if (!error) return next();

    if (error instanceof multer.MulterError) {
      const messages: Record<string, string> = {
        LIMIT_FILE_SIZE:       'Ukuran foto maksimal 2MB',
        LIMIT_UNEXPECTED_FILE: 'Field tidak dikenal. Gunakan: foto, foto_profil, atau file.',
      };
      return res.status(400).json({
        message: messages[error.code] || error.message,
        code: error.code,
      });
    }

    return res.status(400).json({ message: error.message || 'Gagal memproses upload foto profil' });
  });
};

router.get('/me', authenticateToken, useAuthenticatedAlumniId, getAlumniById);
router.put('/me', authenticateToken, useAuthenticatedAlumniId, updateAlumni);
router.put('/me/foto', authenticateToken, useAuthenticatedAlumniId, uploadFotoProfil, updateFotoProfil);
router.put('/me/password', authenticateToken, useAuthenticatedAlumniId, updatePassword);
router.post('/me/riwayat-kuliah', authenticateToken, useAuthenticatedAlumniId, addRiwayatKuliah);
router.post('/me/riwayatKuliah', authenticateToken, useAuthenticatedAlumniId, addRiwayatKuliah);

router.put('/:id/reset-password', authenticateToken, isAdmin, resetPassword);
router.put('/:id/foto', authenticateToken, allowSelfOrAdmin, uploadFotoProfil, updateFotoProfil);
router.put('/:id/password', authenticateToken, allowSelfOrAdmin, updatePassword);
router.post('/:id/riwayat-kuliah', authenticateToken, allowSelfOrAdmin, addRiwayatKuliah);
router.post('/:id/riwayatKuliah', authenticateToken, allowSelfOrAdmin, addRiwayatKuliah);
router.get('/', authenticateToken, isAdmin, getAllAlumni);


router.get('/:id', authenticateToken, allowSelfOrAdmin, getAlumniById);

router.post('/', authenticateToken, isAdmin, createAlumni);

// SESUDAH
router.put('/:id', authenticateToken, allowSelfOrAdmin, updateAlumni);

router.delete('/:id', authenticateToken, allowSelfOrAdmin, deleteAlumni);

export default router;
