import Achievement from '../models/Achievement.js';
import User from '../models/User.js';
import FocusModeSession from '../models/FocusModeSession.js';
import SleepSession from '../models/SleepSession.js';

const BADGES = [
  { id: 'first_focus', name: 'First Focus', emoji: '🎯', xp: 50, check: (u) => u.totalSessions >= 1 },
  { id: 'streak_3', name: '3-Day Streak', emoji: '🔥', xp: 100, check: (u) => u.streak >= 3 },
  { id: 'streak_7', name: 'Week Warrior', emoji: '⚡', xp: 250, check: (u) => u.streak >= 7 },
  { id: 'xp_500', name: 'Rising Star', emoji: '⭐', xp: 150, check: (u) => u.xp >= 500 },
  { id: 'xp_1000', name: 'Mind Master', emoji: '🧠', xp: 300, check: (u) => u.xp >= 1000 },
  { id: 'minutes_60', name: 'Hour Hero', emoji: '⏱️', xp: 75, check: (u) => u.totalMinutes >= 60 },
  { id: 'minutes_300', name: 'Focus Champion', emoji: '🏆', xp: 200, check: (u) => u.totalMinutes >= 300 },
];

export const checkAchievements = async (userId) => {
  const user = await User.findById(userId);
  if (!user) return [];

  const unlocked = [];
  for (const badge of BADGES) {
    if (!badge.check(user)) continue;
    const existing = await Achievement.findOne({ userId, badge: badge.id });
    if (existing) continue;

    const achievement = await Achievement.create({
      userId,
      badge: badge.id,
      streak: user.streak,
      xp: badge.xp,
    });
    user.xp += badge.xp;
    unlocked.push({ ...badge, achievement });
  }

  if (unlocked.length) await user.save();
  return unlocked;
};

export const checkFocusModeAchievements = async (userId) => {
  const completed = await FocusModeSession.countDocuments({ userId, completed: true });
  if (completed >= 5) {
    const existing = await Achievement.findOne({ userId, badge: 'focus_mode_5' });
    if (!existing) {
      await Achievement.create({ userId, badge: 'focus_mode_5', xp: 100 });
      const user = await User.findById(userId);
      user.xp += 100;
      await user.save();
    }
  }
};

export const checkSleepAchievements = async (userId) => {
  const completed = await SleepSession.countDocuments({ userId, completed: true });
  if (completed >= 3) {
    const existing = await Achievement.findOne({ userId, badge: 'sleep_healer' });
    if (!existing) {
      await Achievement.create({ userId, badge: 'sleep_healer', xp: 80 });
      const user = await User.findById(userId);
      user.xp += 80;
      await user.save();
    }
  }
};

export const getBadgeInfo = (badgeId) => {
  const extra = {
    focus_mode_5: { name: 'Focus Flow', emoji: '🎧', xp: 100 },
    sleep_healer: { name: 'Sleep Healer', emoji: '🌙', xp: 80 },
  };
  return BADGES.find((b) => b.id === badgeId) || extra[badgeId] || { name: badgeId, emoji: '🏅', xp: 0 };
};
