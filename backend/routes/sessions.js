import express from 'express';
import FocusSession from '../models/FocusSession.js';
import User from '../models/User.js';
import { protect } from '../middleware/auth.js';
import { checkAchievements } from '../services/achievementService.js';

const router = express.Router();

router.post('/start', protect, async (req, res) => {
  try {
    const session = await FocusSession.create({
      userId: req.userId,
      currentState: 'focused',
      interactionCount: 0,
      duration: 0,
    });

    res.status(201).json({
      success: true,
      data: {
        sessionId: session._id,
        session,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to complete this request. Please try again.' });
  }
});

router.put('/:sessionId/update', protect, async (req, res) => {
  try {
    const { interactionCount } = req.body;
    const session = await FocusSession.findOne({
      _id: req.params.sessionId,
      userId: req.userId,
    });

    if (!session) {
      return res.status(404).json({ success: false, message: 'Session not found' });
    }

    const rate = interactionCount / Math.max(session.duration || 1, 1);
    let currentState = 'focused';
    if (rate > 0.5) currentState = 'focused';
    else if (rate > 0.2) currentState = 'tired';
    else currentState = 'overloaded';

    session.interactionCount = interactionCount;
    session.currentState = currentState;
    await session.save();

    res.json({ success: true, data: { session } });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to complete this request. Please try again.' });
  }
});

router.put('/:sessionId/end', protect, async (req, res) => {
  try {
    const session = await FocusSession.findOne({
      _id: req.params.sessionId,
      userId: req.userId,
    });

    if (!session) {
      return res.status(404).json({ success: false, message: 'Session not found' });
    }

    const { duration } = req.body;
    const finalDuration = duration ?? session.duration;
    const minutes = Math.floor(finalDuration / 60);
    const xpEarned = Math.max(10, minutes * 5 + (session.currentState === 'focused' ? 20 : 0));

    session.duration = finalDuration;
    session.xpEarned = xpEarned;
    session.endedAt = new Date();
    await session.save();

    const user = await User.findById(req.userId);
    user.xp += xpEarned;
    user.totalSessions += 1;
    user.totalMinutes += minutes;
    await user.save();

    await checkAchievements(req.userId);

    res.json({
      success: true,
      data: {
        session,
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          xp: user.xp,
          streak: user.streak,
          totalSessions: user.totalSessions,
          totalMinutes: user.totalMinutes,
        },
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to complete this request. Please try again.' });
  }
});

router.get('/', protect, async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 10;
    const sessions = await FocusSession.find({ userId: req.userId })
      .sort({ createdAt: -1 })
      .limit(limit);

    res.json({ success: true, data: { sessions } });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to complete this request. Please try again.' });
  }
});

router.get('/analytics', protect, async (req, res) => {
  try {
    const days = parseInt(req.query.days) || 7;
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);
    startDate.setHours(0, 0, 0, 0);

    const sessions = await FocusSession.find({
      userId: req.userId,
      createdAt: { $gte: startDate },
      endedAt: { $exists: true },
    });

    const chartMap = {};
    for (let i = 0; i < days; i++) {
      const d = new Date();
      d.setDate(d.getDate() - (days - 1 - i));
      const key = d.toISOString().split('T')[0];
      chartMap[key] = {
        date: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        totalMinutes: 0,
        sessions: 0,
        focusedTime: 0,
        tiredTime: 0,
        overloadedTime: 0,
      };
    }

    sessions.forEach((s) => {
      const key = new Date(s.createdAt).toISOString().split('T')[0];
      if (!chartMap[key]) return;
      const mins = Math.floor(s.duration / 60);
      chartMap[key].totalMinutes += mins;
      chartMap[key].sessions += 1;
      if (s.currentState === 'focused') chartMap[key].focusedTime += mins;
      else if (s.currentState === 'tired') chartMap[key].tiredTime += mins;
      else chartMap[key].overloadedTime += mins;
    });

    res.json({
      success: true,
      data: { chartData: Object.values(chartMap) },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to complete this request. Please try again.' });
  }
});

export default router;
