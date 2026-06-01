import express from 'express';
import FocusModeSession from '../models/FocusModeSession.js';
import User from '../models/User.js';
import { protect } from '../middleware/auth.js';
import { checkFocusModeAchievements } from '../services/achievementService.js';

const router = express.Router();

router.post('/start', protect, async (req, res) => {
  try {
    const { mode, duration } = req.body;
    if (!mode || !duration) {
      return res.status(400).json({
        success: false,
        message: 'mode and duration (seconds) are required',
      });
    }

    const session = await FocusModeSession.create({
      userId: req.userId,
      mode,
      duration,
      completed: false,
    });

    res.status(201).json({ success: true, data: { session } });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.put('/complete', protect, async (req, res) => {
  try {
    const { sessionId, actualDuration } = req.body;
    const session = await FocusModeSession.findOne({
      _id: sessionId,
      userId: req.userId,
    });

    if (!session) {
      return res.status(404).json({ success: false, message: 'Session not found' });
    }

    session.completed = true;
    if (actualDuration) session.duration = actualDuration;
    await session.save();

    const user = await User.findById(req.userId);
    const minutes = Math.floor(session.duration / 60);
    user.totalMinutes += minutes;
    user.xp += Math.max(15, minutes * 3);
    await user.save();

    await checkFocusModeAchievements(req.userId);

    res.json({
      success: true,
      data: {
        session,
        xpEarned: Math.max(15, minutes * 3),
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.get('/history', protect, async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 20;
    const sessions = await FocusModeSession.find({ userId: req.userId })
      .sort({ createdAt: -1 })
      .limit(limit);

    const totalMinutes = sessions
      .filter((s) => s.completed)
      .reduce((sum, s) => sum + Math.floor(s.duration / 60), 0);

    res.json({
      success: true,
      data: { sessions, totalMinutes, totalSessions: sessions.length },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

export default router;
