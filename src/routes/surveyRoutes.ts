import { Router } from 'express';
import { authenticateToken, isAdmin } from '../middleware/auth';
import {
  getAllSurvey, createSurvey, deleteSurvey,
  getPertanyaanBySurvey, createPertanyaan, deletePertanyaan,
  getSurveyBySurveyId, submitJawaban, updatePertanyaan, updateSurveyStatus, updateSurvey
} from '../controllers/surveyController';
import { getRekapSurvey, getDetailHasilSurvey, getDashboardSummary } from '../controllers/surveyController';
import { getDashboardChartData } from '../controllers/surveyController';

const router = Router();

// Survey
router.get('/dashboard-summary', authenticateToken, isAdmin, getDashboardSummary);
router.get('/:id/rekap', authenticateToken, isAdmin, getRekapSurvey);
router.get('/:id/detail-hasil', authenticateToken, isAdmin, getDetailHasilSurvey);
router.get('/', authenticateToken, getAllSurvey);
router.post('/', authenticateToken, isAdmin, createSurvey);
router.put('/:id', authenticateToken, isAdmin, updateSurvey);
router.patch('/:id/status', authenticateToken, isAdmin, updateSurveyStatus);
router.delete('/:id', authenticateToken, isAdmin, deleteSurvey);
router.get('/chart-data', authenticateToken, isAdmin, getDashboardChartData);


// Status cek alumni sudah isi belum
router.get('/:id/status', authenticateToken, getSurveyBySurveyId);

// Pertanyaan
router.put('/pertanyaan/:id', authenticateToken, isAdmin, updatePertanyaan);
router.get('/:id/pertanyaan', authenticateToken, getPertanyaanBySurvey);
router.post('/pertanyaan', authenticateToken, isAdmin, createPertanyaan);
router.delete('/pertanyaan/:id', authenticateToken, isAdmin, deletePertanyaan);

// Jawaban
router.post('/jawaban', authenticateToken, submitJawaban);

export default router;
