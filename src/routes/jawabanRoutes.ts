import express from 'express';
import { submitJawaban, getJawabanBySurvey } from '../controllers/jawabanController';
import { authenticateToken, isAdmin } from '../middleware/auth';

const router = express.Router();

router.post('/', authenticateToken, submitJawaban);
router.get('/survey/:id_survey', authenticateToken, isAdmin, getJawabanBySurvey);

export default router;