import express from 'express';
import { loginAdmin, loginAlumni, logout } from '../controllers/authController';
import { loginLimiter } from '../middleware/rateLimiter';

const router = express.Router();

router.post('/login/admin', loginLimiter, loginAdmin);
router.post('/login/alumni', loginLimiter, loginAlumni);
router.post('/logout', logout);

export default router;