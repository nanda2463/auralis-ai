import express from 'express';
import { protect } from '../middleware/auth.js';
import { getSoundRecommendation } from '../services/recommendationService.js';

const router = express.Router();

router.get('/recommend-sound', protect, async (req, res) => {
  try {
    const recommendation = await getSoundRecommendation(req.userId);
    res.json({ success: true, data: { recommendation } });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

export default router;
