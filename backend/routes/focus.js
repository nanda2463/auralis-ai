import express from 'express';
import FocusModeSession from '../models/FocusModeSession.js';
import User from '../models/User.js';
import { protect } from '../middleware/auth.js';
import { checkFocusModeAchievements } from '../services/achievementService.js';

const router = express.Router();

const clampDurationSeconds = (value) => {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.min(Math.max(Math.round(num), 0), 86400);
};

router.post('/start', protect, async (req, res) => {
  try {
    const { mode, duration } = req.body;
    const safeDuration = clampDurationSeconds(duration);
    if (!mode || safeDuration <= 0) {
      return res.status(400).json({
        success: false,
        message: 'mode and positive duration (seconds) are required',
      });
    }

    const session = await FocusModeSession.create({
      userId: req.userId,
      mode,
      duration: safeDuration,
      completed: false,
    });

    res.status(201).json({ success: true, data: { session } });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to complete this request. Please try again.' });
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

    if (session.completed) {
      return res.json({
        success: true,
        alreadyCompleted: true,
        data: {
          session,
          xpEarned: 0,
        },
      });
    }

    const user = await User.findById(req.userId);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    session.completed = true;
    if (actualDuration !== undefined && actualDuration !== null) {
      session.duration = clampDurationSeconds(actualDuration);
    } else {
      session.duration = clampDurationSeconds(session.duration);
    }
    await session.save();

    const minutes = Math.floor(session.duration / 60);
    const xpEarned = Math.max(15, minutes * 3);
    user.totalMinutes += minutes;
    user.xp += xpEarned;
    await user.save();

    await checkFocusModeAchievements(req.userId);

    res.json({
      success: true,
      data: {
        session,
        xpEarned,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to complete this request. Please try again.' });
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
    res.status(500).json({ success: false, message: 'Unable to complete this request. Please try again.' });
  }
});

export default router;
