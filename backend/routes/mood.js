import express from 'express';
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import MoodEntry from '../models/MoodEntry.js';
import User from '../models/User.js';
import { protect } from '../middleware/auth.js';
import {
  VALID_MOODS,
  normalizeMood,
  analyzeMoodWithNemotron,
  detectEmotionFromText,
  analyzeFacialExpressionsWithNemotron,
} from '../services/nemotronMoodService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const TEMPORAL_SCRIPT_PATH = [
  path.resolve(__dirname, '../cv_engine/temporal_analyzer.py'),
  path.resolve(__dirname, '../../cv_engine/temporal_analyzer.py'),
  path.resolve(process.cwd(), 'cv_engine/temporal_analyzer.py'),
].find((p) => fs.existsSync(p)) || path.resolve(process.cwd(), 'cv_engine/temporal_analyzer.py');

const runPythonTemporalAnalyzer = (sequencePayload) =>
  new Promise((resolve) => {
    try {
      const py = spawn('python', [TEMPORAL_SCRIPT_PATH], { stdio: ['pipe', 'pipe', 'pipe'] });
      let stdout = '';
      let stderr = '';
      const timer = setTimeout(() => {
        py.kill();
        resolve(null);
      }, 6000);

      py.stdout.on('data', (chunk) => {
        stdout += chunk.toString();
      });
      py.stderr.on('data', (chunk) => {
        stderr += chunk.toString();
      });
      py.on('close', (code) => {
        clearTimeout(timer);
        if (code === 0 && stdout.trim()) {
          try {
            resolve(JSON.parse(stdout.trim()));
            return;
          } catch (e) {
            console.warn('Temporal analyzer JSON parse error:', e.message);
          }
        } else if (stderr) {
          console.warn('Temporal analyzer stderr:', stderr.slice(0, 300));
        }
        resolve(null);
      });

      py.stdin.write(JSON.stringify(sequencePayload));
      py.stdin.end();
    } catch (err) {
      console.warn('Failed to spawn temporal analyzer:', err.message);
      resolve(null);
    }
  });

const router = express.Router();

/**
 * Helper to safely parse AI analysis and format mood entry records
 */
const formatMoodEntry = (entry) => {
  const plain = typeof entry.toJSON === 'function' ? entry.toJSON() : { ...entry };
  let parsedAnalysis = null;
  if (plain.aiAnalysis) {
    if (typeof plain.aiAnalysis === 'object') {
      parsedAnalysis = plain.aiAnalysis;
    } else {
      try {
        parsedAnalysis = JSON.parse(plain.aiAnalysis);
      } catch {
        parsedAnalysis = { summary: plain.aiAnalysis };
      }
    }
  }

  return {
    id: plain.id ?? plain._id,
    userId: plain.userId,
    mood: plain.mood,
    journal: plain.journal || '',
    notes: plain.notes || '',
    stressLevel: plain.stressLevel ?? 5,
    energyLevel: plain.energyLevel ?? 5,
    source: plain.source || 'ai_detection',
    confidence: plain.confidence ?? 75,
    userFeedback: plain.userFeedback || 'pending',
    userCorrectedMood: plain.userCorrectedMood || null,
    feedbackNotes: plain.feedbackNotes || null,
    aiAnalysis: parsedAnalysis,
    createdAt: plain.createdAt,
    updatedAt: plain.updatedAt,
  };
};

/**
 * @route   POST /api/mood/detect
 * @desc    CORE FEATURE: AI-Powered Text-Based Emotion Detection via NVIDIA Nemotron
 *          Takes the user's natural language response ("How has your day been? Tell me what's on your mind."),
 *          infers the emotional state with confidence metrics, and saves the record in MySQL.
 * @access  Private
 */
router.post('/detect', protect, async (req, res) => {
  try {
    const { text, notes = '' } = req.body;

    if (!text || !String(text).trim()) {
      return res.status(400).json({
        success: false,
        message: 'Please write a reflection of how your day has been.',
      });
    }

    const journalText = String(text).trim();
    const contextNotes = String(notes || '').trim();

    console.log(`[Auralis AI] Running text-based emotion detection with NVIDIA Nemotron...`);

    // 1. Run NVIDIA Nemotron text-based emotion inference
    const detection = await detectEmotionFromText({
      text: journalText,
      contextNotes,
      userId: req.userId,
    });

    const primaryMood = normalizeMood(detection.primaryEmotion);
    const intensity = Math.min(Math.max(Number(detection.emotionalIntensity) || 5, 1), 10);
    const confidence = Math.min(Math.max(Number(detection.confidenceScore) || 75, 40), 95);

    // 2. Persist to MySQL database with pending user feedback
    const newEntry = await MoodEntry.create({
      userId: req.userId,
      mood: primaryMood,
      journal: journalText,
      notes: contextNotes,
      stressLevel: intensity,
      energyLevel: Math.max(10 - intensity + 2, 2),
      source: 'ai_text_detection',
      confidence,
      userFeedback: 'pending',
      userCorrectedMood: null,
      feedbackNotes: null,
      aiAnalysis: JSON.stringify(detection),
    });

    // 3. Update User's current mood in profile
    const user = await User.findById(req.userId);
    if (user) {
      user.currentMood = primaryMood;
      await user.save();
    }

    res.status(201).json({
      success: true,
      message: 'Emotional state identified and saved by NVIDIA Nemotron',
      data: {
        entry: formatMoodEntry(newEntry),
        detection,
      },
    });
  } catch (error) {
    console.error('Emotion detection error:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Error processing AI emotion detection',
    });
  }
});

/**
 * @route   POST /api/mood/detect-facial
 * @desc    CORE FEATURE: Facial Expression Emotion Detection via WebCam Face Telemetry & NVIDIA Nemotron
 *          Accepts client-side face landmark/expression probabilities and passes them to NVIDIA Nemotron
 *          for cognitive, emotional and behavioral wellness synthesis.
 * @access  Private
 */
router.post('/detect-facial', protect, async (req, res) => {
  try {
    const { facialExpressions, dominantExpression, confidenceScore, journal = '', sequence = null } = req.body;

    if (!facialExpressions && !sequence?.frames?.length) {
      return res.status(400).json({
        success: false,
        message: 'Facial expression or temporal Action Unit sequence telemetry is required.',
      });
    }

    let temporalAnalysis = null;
    if (sequence && Array.isArray(sequence.frames) && sequence.frames.length > 0) {
      temporalAnalysis = await runPythonTemporalAnalyzer(sequence);
    }

    const domExpr = dominantExpression || 'neutral';
    console.log(
      `[Auralis AI] Processing temporal facial telemetry: dominant=${domExpr}, frames=${sequence?.frames?.length || 0}, reliable=${temporalAnalysis?.reliable ?? 'n/a'}`
    );

    // Run NVIDIA Nemotron facial movement analysis grounded in CV telemetry
    const analysis = await analyzeFacialExpressionsWithNemotron({
      facialExpressions: facialExpressions || {},
      dominantExpression: domExpr,
      confidenceScore: confidenceScore || 75,
      journal: journal || 'Temporal facial movement scan',
      temporalAnalysis,
      userId: req.userId,
    });

    const primaryMood = normalizeMood(analysis.primaryEmotion || domExpr);
    const intensity = Math.min(Math.max(Number(analysis.emotionalIntensity) || 5, 1), 10);
    const confidence = Math.min(Math.max(Number(analysis.confidenceScore) || confidenceScore || 75, 40), 98);

    // Persist summary to MySQL database (zero raw video frames stored)
    const newEntry = await MoodEntry.create({
      userId: req.userId,
      mood: primaryMood,
      journal: journal ? String(journal).trim() : 'Temporal facial movement scan',
      notes: `Temporal AU scan (${temporalAnalysis?.microMovementCount ?? 0} micro, ${temporalAnalysis?.macroMovementCount ?? 0} macro, ${confidence.toFixed(0)}%)`,
      stressLevel: intensity,
      energyLevel: Math.max(10 - intensity + 2, 2),
      source: 'facial_expression_detection',
      confidence,
      userFeedback: 'pending',
      userCorrectedMood: null,
      feedbackNotes: null,
      aiAnalysis: JSON.stringify(analysis),
    });

    // Update User's current mood in profile
    const user = await User.findById(req.userId);
    if (user) {
      user.currentMood = primaryMood;
      await user.save();
    }

    res.status(201).json({
      success: true,
      message: 'Temporal facial movement analysis completed by OpenCV + NVIDIA Nemotron',
      data: {
        entry: formatMoodEntry(newEntry),
        analysis,
        detection: analysis,
        temporalAnalysis,
      },
    });
  } catch (error) {
    console.error('Facial expression detection error:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Error processing facial expression detection',
    });
  }
});

/**
 * @route   PUT /api/mood/:id/feedback
 * @desc    Allow user to confirm, correct, or reject the AI's emotion interpretation
 * @access  Private
 */
router.put('/:id/feedback', protect, async (req, res) => {
  try {
    const entry = await MoodEntry.findById(req.params.id);
    if (!entry || Number(entry.userId) !== Number(req.userId)) {
      return res.status(404).json({ success: false, message: 'Mood record not found' });
    }

    const { feedback, correctedMood, notes } = req.body;

    if (!['confirmed', 'corrected', 'rejected'].includes(feedback)) {
      return res.status(400).json({
        success: false,
        message: 'Feedback must be one of: confirmed, corrected, rejected',
      });
    }

    entry.userFeedback = feedback;

    if (feedback === 'corrected' && correctedMood) {
      const normalizedCorrected = normalizeMood(correctedMood);
      entry.mood = normalizedCorrected;
      entry.userCorrectedMood = normalizedCorrected;

      // Update User profile mood as well
      const user = await User.findById(req.userId);
      if (user) {
        user.currentMood = normalizedCorrected;
        await user.save();
      }
    } else if (feedback === 'confirmed') {
      const user = await User.findById(req.userId);
      if (user) {
        user.currentMood = entry.mood;
        await user.save();
      }
    }

    if (notes !== undefined) {
      entry.feedbackNotes = String(notes).trim();
    }

    await entry.save();

    res.json({
      success: true,
      message: `AI interpretation feedback recorded: ${feedback}`,
      data: {
        entry: formatMoodEntry(entry),
      },
    });
  } catch (error) {
    console.error('Record feedback error:', error);
    res.status(500).json({ success: false, message: error.message || 'Error saving user feedback' });
  }
});

/**
 * @route   GET /api/mood/trends
 * @desc    Returns weekly and monthly emotional trend analytics from actual saved MySQL records
 * @access  Private
 */
router.get('/trends', protect, async (req, res) => {
  try {
    const { days = 30 } = req.query;
    const numDays = Math.min(Math.max(Number(days) || 30, 7), 90);

    const sinceDate = new Date();
    sinceDate.setDate(sinceDate.getDate() - numDays);

    const allEntries = await MoodEntry.find({
      userId: req.userId,
    }).sort({ createdAt: -1 });

    const plainEntries = allEntries.map(formatMoodEntry);
    const windowEntries = plainEntries.filter((e) => new Date(e.createdAt) >= sinceDate);

    // Emotion frequency
    const emotionFrequency = {};
    let totalIntensity = 0;
    let confirmedCount = 0;
    let correctedCount = 0;
    let rejectedCount = 0;

    windowEntries.forEach((e) => {
      const m = e.mood.toLowerCase();
      emotionFrequency[m] = (emotionFrequency[m] || 0) + 1;
      totalIntensity += Number(e.stressLevel) || 5;

      if (e.userFeedback === 'confirmed') confirmedCount++;
      else if (e.userFeedback === 'corrected') correctedCount++;
      else if (e.userFeedback === 'rejected') rejectedCount++;
    });

    const totalInWindow = windowEntries.length;
    const avgIntensity = totalInWindow > 0 ? (totalIntensity / totalInWindow).toFixed(1) : '5.0';
    const accuracyRate =
      confirmedCount + correctedCount > 0
        ? Math.round((confirmedCount / (confirmedCount + correctedCount + rejectedCount)) * 100)
        : 85;

    // Daily Timeline aggregate
    const timelineMap = {};
    for (let i = numDays - 1; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = d.toISOString().split('T')[0];
      timelineMap[key] = { date: key.slice(5), count: 0, avgIntensity: 0, moods: [] };
    }

    windowEntries.forEach((e) => {
      const dayKey = new Date(e.createdAt).toISOString().split('T')[0];
      if (timelineMap[dayKey]) {
        timelineMap[dayKey].count++;
        timelineMap[dayKey].moods.push(e.mood);
        timelineMap[dayKey].avgIntensity = e.stressLevel;
      }
    });

    const timeline = Object.values(timelineMap);

    res.json({
      success: true,
      data: {
        totalEntries: totalInWindow,
        avgIntensity,
        accuracyRate,
        feedbackStats: {
          confirmed: confirmedCount,
          corrected: correctedCount,
          rejected: rejectedCount,
        },
        emotionFrequency,
        timeline,
      },
    });
  } catch (error) {
    console.error('Fetch trends error:', error);
    res.status(500).json({ success: false, message: error.message || 'Error fetching trend analytics' });
  }
});

/**
 * @route   GET /api/mood
 * @desc    Fetch mood entries for the authenticated user
 * @access  Private
 */
router.get('/', protect, async (req, res) => {
  try {
    const { mood, search, limit = 50, page = 1 } = req.query;
    const filter = { userId: req.userId };

    if (mood && mood !== 'all') {
      filter.mood = normalizeMood(mood);
    }

    const sort = { createdAt: -1 };
    const allEntries = await MoodEntry.find(filter).sort(sort);

    let entries = allEntries.map(formatMoodEntry);

    // Search filter across journal, notes, feedback notes, and mood
    if (search && String(search).trim()) {
      const q = String(search).trim().toLowerCase();
      entries = entries.filter(
        (e) =>
          (e.journal && e.journal.toLowerCase().includes(q)) ||
          (e.notes && e.notes.toLowerCase().includes(q)) ||
          e.mood.toLowerCase().includes(q)
      );
    }

    // Pagination
    const pageNum = Math.max(Number(page) || 1, 1);
    const limitNum = Math.min(Math.max(Number(limit) || 50, 1), 100);
    const total = entries.length;
    const paginated = entries.slice((pageNum - 1) * limitNum, pageNum * limitNum);

    res.json({
      success: true,
      data: {
        entries: paginated,
        total,
        page: pageNum,
        totalPages: Math.ceil(total / limitNum),
      },
    });
  } catch (error) {
    console.error('Fetch mood entries error:', error);
    res.status(500).json({ success: false, message: error.message || 'Error fetching mood entries' });
  }
});

/**
 * @route   GET /api/mood/:id
 * @desc    Get single mood entry by ID
 * @access  Private
 */
router.get('/:id', protect, async (req, res) => {
  try {
    const entry = await MoodEntry.findById(req.params.id);
    if (!entry || Number(entry.userId) !== Number(req.userId)) {
      return res.status(404).json({ success: false, message: 'Mood entry not found' });
    }

    res.json({
      success: true,
      data: {
        entry: formatMoodEntry(entry),
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

/**
 * @route   POST /api/mood
 * @desc    Create and analyze a new mood entry using NVIDIA Nemotron
 * @access  Private
 */
router.post('/', protect, async (req, res) => {
  try {
    const { mood, journal = '', notes = '', stressLevel = 5, energyLevel = 5 } = req.body;

    if (!journal && !mood) {
      return res.status(400).json({ success: false, message: 'Please share your thoughts or mood.' });
    }

    const journalText = String(journal || '').trim();
    const contextNotes = String(notes || '').trim();

    let aiAnalysis;
    let determinedMood = mood ? normalizeMood(mood) : 'neutral';
    let confidence = 75;

    if (journalText) {
      // Use text-based emotion detection
      aiAnalysis = await detectEmotionFromText({ text: journalText, contextNotes });
      determinedMood = normalizeMood(aiAnalysis.primaryEmotion || determinedMood);
      confidence = aiAnalysis.confidenceScore || 75;
    } else {
      aiAnalysis = await analyzeMoodWithNemotron({
        mood: determinedMood,
        journal: journalText,
        notes: contextNotes,
        stressLevel,
        energyLevel,
      });
    }

    // Persist to MySQL Database
    const newEntry = await MoodEntry.create({
      userId: req.userId,
      mood: determinedMood,
      journal: journalText,
      notes: contextNotes,
      stressLevel: Number(stressLevel) || 5,
      energyLevel: Number(energyLevel) || 5,
      confidence,
      userFeedback: 'pending',
      aiAnalysis: JSON.stringify(aiAnalysis),
      source: journalText ? 'ai_text_detection' : 'manual',
    });

    // Update User's current mood in profile
    const user = await User.findById(req.userId);
    if (user) {
      user.currentMood = determinedMood;
      await user.save();
    }

    res.status(201).json({
      success: true,
      message: 'Mood entry saved and analyzed by NVIDIA Nemotron',
      data: {
        entry: formatMoodEntry(newEntry),
      },
    });
  } catch (error) {
    console.error('Create mood entry error:', error);
    res.status(500).json({ success: false, message: error.message || 'Error creating mood entry' });
  }
});

/**
 * @route   PUT /api/mood/:id
 * @desc    Edit an existing mood entry and re-run Nemotron analysis
 * @access  Private
 */
router.put('/:id', protect, async (req, res) => {
  try {
    const entry = await MoodEntry.findById(req.params.id);
    if (!entry || Number(entry.userId) !== Number(req.userId)) {
      return res.status(404).json({ success: false, message: 'Mood entry not found' });
    }

    const { journal, notes } = req.body;
    const updatedJournal = journal !== undefined ? String(journal).trim() : (entry.journal || '');
    const updatedNotes = notes !== undefined ? String(notes).trim() : (entry.notes || '');

    // Re-run NVIDIA Nemotron detection
    console.log(`Re-analyzing updated mood entry with NVIDIA Nemotron...`);
    const detection = await detectEmotionFromText({
      text: updatedJournal,
      contextNotes: updatedNotes,
    });

    entry.mood = normalizeMood(detection.primaryEmotion);
    entry.journal = updatedJournal;
    entry.notes = updatedNotes;
    entry.confidence = detection.confidenceScore || 75;
    entry.aiAnalysis = JSON.stringify(detection);
    entry.userFeedback = 'pending';
    await entry.save();

    res.json({
      success: true,
      message: 'Mood entry updated and re-analyzed by NVIDIA Nemotron',
      data: {
        entry: formatMoodEntry(entry),
      },
    });
  } catch (error) {
    console.error('Update mood entry error:', error);
    res.status(500).json({ success: false, message: error.message || 'Error updating mood entry' });
  }
});

/**
 * @route   DELETE /api/mood/:id
 * @desc    Delete a mood entry
 * @access  Private
 */
router.delete('/:id', protect, async (req, res) => {
  try {
    const entry = await MoodEntry.findById(req.params.id);
    if (!entry || Number(entry.userId) !== Number(req.userId)) {
      return res.status(404).json({ success: false, message: 'Mood entry not found' });
    }

    await MoodEntry.findByIdAndDelete(req.params.id);

    res.json({
      success: true,
      message: 'Mood entry deleted successfully',
      data: {
        deletedId: Number(req.params.id),
      },
    });
  } catch (error) {
    console.error('Delete mood entry error:', error);
    res.status(500).json({ success: false, message: error.message || 'Error deleting mood entry' });
  }
});

export default router;
