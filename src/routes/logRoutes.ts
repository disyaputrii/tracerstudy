import express from 'express';
import { getLogs } from '../controllers/logController';
import { authenticateToken, isAdmin } from '../middleware/auth';

const router = express.Router();

router.get('/:role', authenticateToken, isAdmin, getLogs);

export default router;