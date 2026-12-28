import express from 'express';
import MoodEntry from '../models/MoodEntry.js';
import FocusModeSession from '../models/FocusModeSession.js';
import FocusSession from '../models/FocusSession.js';
import VoiceAnalysis from '../models/VoiceAnalysis.js';
import { protect } from '../middleware/auth.js';

const router = express.Router();

router.get('/mood-summary', protect, async (req, res) => {
  try {
    const days = parseInt(req.query.days) || 7;
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);
    startDate.setHours(0, 0, 0, 0);

    const moods = await MoodEntry.find({
      userId: req.userId,
      createdAt: { $gte: startDate },
    });

    const focusMode = await FocusModeSession.find({
      userId: req.userId,
      completed: true,
      createdAt: { $gte: startDate },
    });

    const focusSessions = await FocusSession.find({
      userId: req.userId,
      endedAt: { $exists: true },
      createdAt: { $gte: startDate },
    });

    const voiceAnalyses = await VoiceAnalysis.find({
      userId: req.userId,
      createdAt: { $gte: startDate },
    });

    const moodFrequency = {};
    moods.forEach((m) => {
      moodFrequency[m.mood] = (moodFrequency[m.mood] || 0) + 1;
    });

    const moodScores = {
      happy: 9,
      excited: 9,
      calm: 7,
      focused: 8,
      neutral: 5,
      tired: 4,
      anxious: 3,
      stressed: 2,
      sad: 2,
      overwhelmed: 1,
    };
    const avgMood =
      moods.length > 0
        ? moods.reduce((s, m) => s + (moodScores[m.mood] || 5), 0) / moods.length
        : 5;

    const mostCommonEmotion =
      Object.entries(moodFrequency).sort((a, b) => b[1] - a[1])[0]?.[0] || 'calm';

    const focusHours =
      (focusMode.reduce((s, f) => s + f.duration, 0) +
        focusSessions.reduce((s, f) => s + f.duration, 0)) /
      3600;

    const weeklyTrends = [];
    for (let i = 0; i < days; i++) {
      const d = new Date();
      d.setDate(d.getDate() - (days - 1 - i));
      d.setHours(0, 0, 0, 0);
      const next = new Date(d);
      next.setDate(next.getDate() + 1);

      const dayMoods = moods.filter((m) => m.createdAt >= d && m.createdAt < next);
      const dayStress =
        dayMoods.length > 0
          ? dayMoods.reduce((s, m) => s + m.stressLevel, 0) / dayMoods.length
          : null;

      const dayFocusMins =
        focusMode
          .filter((f) => f.createdAt >= d && f.createdAt < next)
          .reduce((s, f) => s + Math.floor(f.duration / 60), 0) +
        focusSessions
          .filter((f) => f.createdAt >= d && f.createdAt < next)
          .reduce((s, f) => s + Math.floor(f.duration / 60), 0);

      weeklyTrends.push({
        date: d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }),
        moodScore:
          dayMoods.length > 0
            ? dayMoods.reduce((s, m) => s + (moodScores[m.mood] || 5), 0) / dayMoods.length
            : null,
        stress: dayStress,
        focusMinutes: dayFocusMins,
      });
    }

    const stressTrend = weeklyTrends.map((w) => ({
      date: w.date,
      stress: w.stress ?? 5,
    }));

    res.json({
      success: true,
      data: {
        averageMood: Math.round(avgMood * 10) / 10,
        totalSessions: moods.length + focusMode.length + focusSessions.length,
        moodFrequency,
        mostCommonEmotion,
        focusHours: Math.round(focusHours * 10) / 10,
        weeklyTrends,
        stressTrend,
        voiceCount: voiceAnalyses.length,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to complete this request. Please try again.' });
  }
});

router.post('/mood', protect, async (req, res) => {
  try {
    const { mood, stressLevel, source } = req.body;
    const entry = await MoodEntry.create({
      userId: req.userId,
      mood,
      stressLevel: stressLevel ?? 5,
      source: source || 'manual',
    });
    res.status(201).json({ success: true, data: { entry } });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to complete this request. Please try again.' });
  }
});

export default router;
