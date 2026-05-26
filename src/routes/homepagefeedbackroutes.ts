// src/routes/homepageFeedbackRoutes.ts
// Daftarkan di app.ts/index.ts dengan:
//   app.use("/api/homepage-feedback", homepageFeedbackRouter);

import { Router } from "express";
import {
  getHomepageFeedback,
  addHomepageFeedback,
  removeHomepageFeedback,
} from "../controllers/homepagefeedbackcontroller";
import { authenticateToken, isAdmin } from "../middleware/auth";

const router = Router();

// Publik — Beranda.tsx membaca ini tanpa token
router.get("/", getHomepageFeedback);

// Admin only — toggle on/off dari AdminDetailHasilSurvey
router.post("/", authenticateToken, isAdmin, addHomepageFeedback);
router.delete("/", authenticateToken, isAdmin, removeHomepageFeedback);

export default router;