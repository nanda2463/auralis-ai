import express from 'express';
import Reflection from '../models/Reflection.js';
import MoodEntry from '../models/MoodEntry.js';
import User from '../models/User.js';
import { protect } from '../middleware/auth.js';
import { generateReflection } from '../services/reflectionGenerator.js';

const router = express.Router();

const AI_RESPONSES = {
  stressed: [
    "I hear that you're feeling overwhelmed. Let's take this one breath at a time.",
    'Stress is a signal, not a failure. What feels most heavy right now?',
  ],
  anxious: [
    "Anxiety can feel intense, but you're safe in this moment. What's on your mind?",
    'Your feelings are valid. Would grounding yourself with a slow breath help?',
  ],
  sad: [
    "It's okay to feel low. You don't have to carry this alone.",
    'Thank you for sharing. Small steps forward still count.',
  ],
  happy: [
    "That's wonderful to hear! What's contributing to this positive energy?",
    'Celebrating these moments helps anchor them. Tell me more!',
  ],
  calm: [
    "You sound centered today. That's a beautiful place to be.",
    'Mindfulness shows in your words. How can we nurture this calm?',
  ],
  default: [
    "I'm here to listen. Tell me more about how you're feeling.",
    'Thank you for sharing. What would feel supportive right now?',
  ],
};

router.post('/message', protect, async (req, res) => {
  try {
    const { message, history = [] } = req.body;
    const reflection = generateReflection([...history, { content: message }]);
    const mood = reflection.mood;

    const responses = AI_RESPONSES[mood] || AI_RESPONSES.default;
    const reply = responses[Math.floor(Math.random() * responses.length)];

    res.json({
      success: true,
      data: {
        reply,
        detectedMood: mood,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.post('/end-session', protect, async (req, res) => {
  try {
    const { messages = [] } = req.body;
    const generated = generateReflection(messages);

    const reflection = await Reflection.create({
      userId: req.userId,
      ...generated,
    });

    await MoodEntry.create({
      userId: req.userId,
      mood: generated.mood,
      stressLevel: generated.stressLevel,
      source: 'chat',
    });

    const user = await User.findById(req.userId);
    user.currentMood = ['happy', 'calm', 'focused'].includes(generated.mood)
      ? generated.mood
      : generated.mood === 'stressed'
      ? 'stressed'
      : generated.mood === 'anxious'
      ? 'anxious'
      : generated.mood === 'sad'
      ? 'sad'
      : 'calm';
    await user.save();

    res.json({
      success: true,
      data: { reflection },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

export default router;
