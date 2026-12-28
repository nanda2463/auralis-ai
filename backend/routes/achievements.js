import express from 'express';
import Achievement from '../models/Achievement.js';
import User from '../models/User.js';
import FocusModeSession from '../models/FocusModeSession.js';
import { protect } from '../middleware/auth.js';
import { getBadgeInfo } from '../services/achievementService.js';

const router = express.Router();

router.get('/', protect, async (req, res) => {
  try {
    const user = await User.findById(req.userId);
    const achievements = await Achievement.find({ userId: req.userId }).sort({
      unlockedAt: -1,
    });

    const badges = achievements.map((a) => ({
      ...getBadgeInfo(a.badge),
      id: a.badge,
      unlockedAt: a.unlockedAt,
      xp: a.xp,
    }));

    const weekStart = new Date();
    weekStart.setDate(weekStart.getDate() - weekStart.getDay());
    weekStart.setHours(0, 0, 0, 0);

    const weeklyFocus = await FocusModeSession.find({
      userId: req.userId,
      completed: true,
      createdAt: { $gte: weekStart },
    });

    const weeklyMinutes = weeklyFocus.reduce(
      (s, f) => s + Math.floor(f.duration / 60),
      0
    );

    res.json({
      success: true,
      data: {
        xp: user.xp,
        streak: user.streak,
        badges,
        weeklyGoal: user.weeklyGoalMinutes || 300,
        weeklyProgress: weeklyMinutes,
        totalBadges: badges.length,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to complete this request. Please try again.' });
  }
});

export default router;
