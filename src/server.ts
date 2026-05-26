import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';

// Load environment variables immediately on startup
dotenv.config();

if (!process.env.JWT_SECRET) {
  console.error("❌ ERROR: JWT_SECRET tidak terdefinisi di variabel environment (.env)!");
  process.exit(1);
}

import {
  ensureAlbumFotoTable,
  ensureHomepageFeedbackTable,
  ensureSurveyStatusColumn,
  ensureSurveyYearsColumnSupportsMultiple,
  testConnection,
} from './config/database';

// Import routes
import authRoutes from './routes/authRoutes';
import alumniRoutes from './routes/alumniRoutes';
import surveyRoutes from './routes/surveyRoutes';
import jawabanRoutes from './routes/jawabanRoutes';
import userRoutes from './routes/userRoutes';
import logRoutes from './routes/logRoutes';
import pertanyaanRoutes from './routes/pertanyaanRoutes';
import albumRoutes from './routes/albumRoutes';
import homepageFeedbackRoutes from './routes/homepagefeedbackroutes';

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
const defaultOrigins = 'http://localhost:8080,http://localhost:5173,http://localhost:3000';
const allowedOrigins = `${defaultOrigins},${process.env.CORS_ORIGIN || ''}`
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean)
  .filter((origin, index, origins) => origins.indexOf(origin) === index);

app.use(cors({
  origin: (origin, callback) => {
    const isLocalDevelopmentOrigin =
      process.env.NODE_ENV !== 'production' &&
      origin &&
      /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);

    if (!origin || allowedOrigins.includes(origin) || isLocalDevelopmentOrigin) {
      return callback(null, true);
    }

    return callback(new Error('Origin tidak diizinkan oleh CORS'));
  },
  credentials: true
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/alumni', alumniRoutes);
app.use('/api', pertanyaanRoutes);
app.use('/api/survey', surveyRoutes);
app.use('/api/jawaban', jawabanRoutes);
app.use("/api", userRoutes);
app.use('/api/logs', logRoutes);
app.use('/api/album', albumRoutes);
app.use('/api/homepage-feedback', homepageFeedbackRoutes);
app.use('/api/survey/homepage-feedback', homepageFeedbackRoutes);
app.use('/api/survey/kesan-pesan', homepageFeedbackRoutes);
app.use('/uploads', express.static('uploads'));


// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'OK', message: 'Server is running' });
});

// Serve frontend static files
app.use(express.static(path.join(__dirname, '../public')));

// SPA fallback - semua non-API route ke index.html
app.get(/.*/, (req, res) => {
  if (req.path.startsWith('/api')) {
    return res.status(404).json({ message: 'Route not found' });
  }
  res.sendFile(path.join(__dirname, '../public/index.html'));
});

// Start server
const startServer = async () => {
  try {
    await testConnection();
    await ensureAlbumFotoTable();
    await ensureHomepageFeedbackTable();
    await ensureSurveyYearsColumnSupportsMultiple();
    await ensureSurveyStatusColumn();
    app.listen(PORT, () => {
      console.log(`🚀 Server running on port ${PORT}`);
      console.log(`📍 Environment: ${process.env.NODE_ENV}`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
};

startServer();
