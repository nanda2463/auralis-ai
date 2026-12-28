import express from 'express';
import Reflection from '../models/Reflection.js';
import { protect } from '../middleware/auth.js';

const router = express.Router();

router.post('/', protect, async (req, res) => {
  try {
    const {
      summary,
      mood,
      emotionalState,
      stressLevel,
      positiveObservations,
      recommendations,
    } = req.body;

    const reflection = await Reflection.create({
      userId: req.userId,
      summary,
      mood,
      emotionalState,
      stressLevel,
      positiveObservations: positiveObservations || [],
      recommendations: recommendations || [],
    });

    res.status(201).json({ success: true, data: { reflection } });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to complete this request. Please try again.' });
  }
});

router.get('/', protect, async (req, res) => {
  try {
    const { mood, search, limit = 50 } = req.query;
    const filter = { userId: req.userId };
    if (mood && mood !== 'all') filter.mood = mood;
    if (search) {
      filter.$or = [
        { summary: { $regex: search, $options: 'i' } },
        { emotionalState: { $regex: search, $options: 'i' } },
      ];
    }

    const reflections = await Reflection.find(filter)
      .sort({ createdAt: -1 })
      .limit(parseInt(limit));

    res.json({ success: true, data: { reflections } });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to complete this request. Please try again.' });
  }
});

export default router;
