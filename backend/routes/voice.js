import express from 'express';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import VoiceAnalysis from '../models/VoiceAnalysis.js';
import MoodEntry from '../models/MoodEntry.js';
import User from '../models/User.js';
import { protect } from '../middleware/auth.js';
import { analyzeVoiceBuffer } from '../services/voiceAnalysisService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadDir = path.join(__dirname, '../uploads');

if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: uploadDir,
  filename: (req, file, cb) => {
    cb(null, `voice-${req.userId}-${Date.now()}.webm`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
});

const router = express.Router();

router.post('/analyze', protect, upload.single('audio'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No audio file provided' });
    }

    const analysis = await analyzeVoiceBuffer(req.file.path);

    const record = await VoiceAnalysis.create({
      userId: req.userId,
      emotion: analysis.emotion,
      confidence: analysis.confidence,
      scores: analysis.scores,
    });

    const moodMap = {
      stress: 'stressed',
      sadness: 'sad',
      calmness: 'calm',
      energy: 'happy',
    };

    await MoodEntry.create({
      userId: req.userId,
      mood: moodMap[analysis.emotion] || 'neutral',
      stressLevel: Math.round(analysis.scores.stress * 10),
      source: 'voice',
    });

    const user = await User.findById(req.userId);
    user.currentMood = moodMap[analysis.emotion] || 'calm';
    await user.save();

    fs.unlink(req.file.path, () => {});

    res.json({
      success: true,
      data: {
        analysis: record,
        scores: analysis.scores,
        emotion: analysis.emotion,
        confidence: analysis.confidence,
      },
    });
  } catch (error) {
    if (req.file?.path) fs.unlink(req.file.path, () => {});
    res.status(500).json({ success: false, message: 'Unable to complete this request. Please try again.' });
  }
});

router.get('/history', protect, async (req, res) => {
  try {
    const analyses = await VoiceAnalysis.find({ userId: req.userId })
      .sort({ createdAt: -1 })
      .limit(20);
    res.json({ success: true, data: { analyses } });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to complete this request. Please try again.' });
  }
});

export default router;
