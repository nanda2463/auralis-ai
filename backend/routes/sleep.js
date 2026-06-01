import express from 'express';
import SleepSession from '../models/SleepSession.js';
import User from '../models/User.js';
import { protect } from '../middleware/auth.js';
import { checkSleepAchievements } from '../services/achievementService.js';

const router = express.Router();

router.post('/start', protect, async (req, res) => {
  try {
    const { soundType } = req.body;
    const session = await SleepSession.create({
      userId: req.userId,
      soundType: soundType || 'rain',
      completed: false,
    });
    res.status(201).json({ success: true, data: { session } });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.put('/complete', protect, async (req, res) => {
  try {
    const { sessionId, duration } = req.body;
    const session = await SleepSession.findOne({
      _id: sessionId,
      userId: req.userId,
    });

    if (!session) {
      return res.status(404).json({ success: false, message: 'Session not found' });
    }

    session.duration = duration || 0;
    session.completed = true;
    await session.save();

    const user = await User.findById(req.userId);
    const minutes = Math.floor(session.duration / 60);
    user.sleepTherapyMinutes = (user.sleepTherapyMinutes || 0) + minutes;
    user.xp += Math.max(10, minutes * 2);
    await user.save();

    await checkSleepAchievements(req.userId);

    res.json({
      success: true,
      data: {
        session,
        totalSleepTherapyMinutes: user.sleepTherapyMinutes,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.get('/stats', protect, async (req, res) => {
  try {
    const user = await User.findById(req.userId);
    const sessions = await SleepSession.find({
      userId: req.userId,
      completed: true,
    }).sort({ createdAt: -1 });

    res.json({
      success: true,
      data: {
        totalSleepTherapyMinutes: user.sleepTherapyMinutes || 0,
        sessions: sessions.slice(0, 10),
        totalSessions: sessions.length,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

export default router;
