import express from 'express';
import { randomUUID } from 'node:crypto';
import { backgroundExtension } from '../services/backgroundImage.js';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { protect } from '../middleware/auth.js';
import UserEnvironmentPreference from '../models/UserEnvironmentPreference.js';
import EnvironmentPreset from '../models/EnvironmentPreset.js';
import { generateJson } from '../services/llmService.js';

const router = express.Router();

const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads/environments');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 4 },
});

const VALID_ENVIRONMENTS = [
  'mountain_escape',
  'ocean_world',
  'enchanted_forest',
  'rainy_window',
  'cosmic_universe',
  'cyberpunk_city',
  'arctic_aurora',
  'zen_garden',
  'city_nights',
  'cozy_library',
  'desert_dunes',
  'cloud_kingdom',
];

const DEFAULT_PREFS = {
  activeEnvironmentId: 'cosmic_universe',
  customBackgroundUrl: null,
  isAnimated: true,
  brightness: 0.9,
  animationIntensity: 0.75,
  accentColor: '#38bdf8',
  particlesEnabled: true,
  ambientAudioEnabled: false,
  soundMix: {},
  contextAwareEnabled: false,
  contextEnvironments: {
    dashboard: 'cosmic_universe',
    study: 'cozy_library',
    focus: 'rainy_window',
    vision: 'cyberpunk_city',
    journal: 'zen_garden',
  },
  aiAutoRecommend: true,
};

async function getOrCreatePrefs(userId) {
  let prefs = await UserEnvironmentPreference.findOne({ userId });
  if (!prefs) {
    prefs = await UserEnvironmentPreference.create({ userId, ...DEFAULT_PREFS });
  }
  return prefs;
}

/**
 * GET /api/environments/preferences
 */
router.get('/preferences', protect, async (req, res) => {
  try {
    const prefs = await getOrCreatePrefs(req.userId);
    const presets = await EnvironmentPreset.find({ userId: req.userId }).sort({ createdAt: -1 });
    res.json({ success: true, data: { preferences: prefs, presets } });
  } catch (error) {
    res.status(500).json({ success: false, message: "Environment request failed." });
  }
});

/**
 * PUT /api/environments/preferences
 */
router.put('/preferences', protect, async (req, res) => {
  try {
    const prefs = await getOrCreatePrefs(req.userId);
    const body = req.body || {};

    if (body.activeEnvironmentId && VALID_ENVIRONMENTS.includes(body.activeEnvironmentId)) {
      prefs.activeEnvironmentId = body.activeEnvironmentId;
    }
    if (body.customBackgroundUrl !== undefined) {
      prefs.customBackgroundUrl = body.customBackgroundUrl ? String(body.customBackgroundUrl).slice(0, 500) : null;
    }
    if (typeof body.isAnimated === 'boolean') prefs.isAnimated = body.isAnimated;
    if (body.brightness !== undefined) {
      prefs.brightness = Math.min(1.2, Math.max(0.35, Number(body.brightness) || 0.9));
    }
    if (body.animationIntensity !== undefined) {
      prefs.animationIntensity = Math.min(1.0, Math.max(0.0, Number(body.animationIntensity) || 0.75));
    }
    if (body.accentColor && /^#[0-9a-fA-F]{6}$/.test(body.accentColor)) {
      prefs.accentColor = body.accentColor;
    }
    if (typeof body.particlesEnabled === 'boolean') prefs.particlesEnabled = body.particlesEnabled;
    if (typeof body.ambientAudioEnabled === 'boolean') prefs.ambientAudioEnabled = body.ambientAudioEnabled;
    if (body.soundMix && typeof body.soundMix === 'object') prefs.soundMix = body.soundMix;
    if (typeof body.contextAwareEnabled === 'boolean') prefs.contextAwareEnabled = body.contextAwareEnabled;
    if (body.contextEnvironments && typeof body.contextEnvironments === 'object') {
      const cleaned = { ...(prefs.contextEnvironments || {}) };
      for (const k of ['dashboard', 'study', 'focus', 'vision', 'journal']) {
        if (VALID_ENVIRONMENTS.includes(body.contextEnvironments[k])) {
          cleaned[k] = body.contextEnvironments[k];
        }
      }
      prefs.contextEnvironments = cleaned;
    }
    if (typeof body.aiAutoRecommend === 'boolean') prefs.aiAutoRecommend = body.aiAutoRecommend;

    await prefs.save();
    res.json({ success: true, data: { preferences: prefs } });
  } catch (error) {
    res.status(500).json({ success: false, message: "Environment request failed." });
  }
});

/**
 * POST /api/environments/reset
 */
router.post('/reset', protect, async (req, res) => {
  try {
    const prefs = await getOrCreatePrefs(req.userId);
    Object.assign(prefs, DEFAULT_PREFS);
    await prefs.save();
    res.json({ success: true, data: { preferences: prefs } });
  } catch (error) {
    res.status(500).json({ success: false, message: "Environment request failed." });
  }
});

/**
 * POST /api/environments/upload
 * Securely stores custom user wallpaper on disk (never in DB).
 */
router.post('/upload', protect, upload.single('background'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No image file uploaded.' });
    }
    const extension = backgroundExtension(req.file.buffer, req.file.mimetype);
    if (!extension) return res.status(400).json({ success: false, message: 'Choose a valid JPG, PNG, WebP or AVIF image.' });
    const filename = randomUUID() + extension;
    const url = '/uploads/environments/' + filename;
    const prefs = await getOrCreatePrefs(req.userId);
    const target = path.join(UPLOAD_DIR, filename);
    await fs.promises.writeFile(target, req.file.buffer, { flag: 'wx' });
    prefs.customBackgroundUrl = url;
    try {
      await prefs.save();
    } catch (error) {
      await fs.promises.rm(target, { force: true });
      throw error;
    }
    res.status(201).json({ success: true, data: { customBackgroundUrl: url, preferences: prefs } });
  } catch (error) {
    res.status(500).json({ success: false, message: "Environment request failed." });
  }
});

/**
 * POST /api/environments/presets
 */
router.post('/presets', protect, async (req, res) => {
  try {
    const { name, config } = req.body;
    if (!name || !String(name).trim() || !config) {
      return res.status(400).json({ success: false, message: 'Preset name and configuration are required.' });
    }
    const preset = await EnvironmentPreset.create({
      userId: req.userId,
      name: String(name).trim().slice(0, 120),
      config,
    });
    res.status(201).json({ success: true, data: { preset } });
  } catch (error) {
    res.status(500).json({ success: false, message: "Environment request failed." });
  }
});

/**
 * DELETE /api/environments/presets/:id
 */
router.delete('/presets/:id', protect, async (req, res) => {
  try {
    const deleted = await EnvironmentPreset.destroy({ id: req.params.id, userId: req.userId });
    if (!deleted) return res.status(404).json({ success: false, message: 'Preset not found.' });
    res.json({ success: true, message: 'Preset deleted.' });
  } catch (error) {
    res.status(500).json({ success: false, message: "Environment request failed." });
  }
});

/**
 * POST /api/environments/recommend
 * Suggests an environment ONLY from user-selected mood / voluntary journal text / activity mode.
 * Never uses facial recognition, voice, or camera data.
 */
router.post('/recommend', protect, async (req, res) => {
  const { selectedMood = 'calm', journalText = '', activityMode = 'study' } = req.body || {};

  const heuristicMap = {
    stressed: { environmentId: 'rainy_window', soundMix: { rain: 0.65 }, accentColor: '#38bdf8', reason: 'Soft rain and muted city bokeh create a grounded, low-stimulation space when feeling stressed.' },
    tired: { environmentId: 'cozy_library', soundMix: { cafe: 0.4, brown_noise: 0.3 }, accentColor: '#fbbf24', reason: 'Warm library lighting and gentle brown noise offer comfort without harsh visual contrast.' },
    overwhelmed: { environmentId: 'enchanted_forest', soundMix: { forest: 0.6 }, accentColor: '#34d399', reason: 'Natural greenery and slow fireflies help visually declutter when feeling overwhelmed.' },
    happy: { environmentId: 'cosmic_universe', soundMix: { lofi: 0.45 }, accentColor: '#818cf8', reason: 'Expansive starfields and nebulae complement an energized, upbeat mood.' },
    calm: { environmentId: 'zen_garden', soundMix: { ocean: 0.4 }, accentColor: '#34d399', reason: 'Minimalist water ripples and drifting petals preserve your calm equilibrium.' },
    motivated: { environmentId: 'cyberpunk_city', soundMix: { lofi: 0.55 }, accentColor: '#22d3ee', reason: 'Crisp neon skyline geometry pairs well with high-momentum focus.' },
    focused: { environmentId: 'mountain_escape', soundMix: { brown_noise: 0.5 }, accentColor: '#818cf8', reason: 'Open alpine horizons reduce visual distractions during deep work.' },
  };

  const base = heuristicMap[String(selectedMood).toLowerCase()] || heuristicMap.calm;

  try {
    const prompt = `User voluntarily selected mood: "${selectedMood}". Activity mode: "${activityMode}". Optional journal note: "${String(journalText).slice(0, 300)}".
Available environment IDs: ${VALID_ENVIRONMENTS.join(', ')}.
Return strictly valid JSON: {"environmentId":"one_valid_id","reason":"1-2 gentle sentences explaining why this atmosphere might feel supportive without claiming to diagnose or know their exact feelings."}`;

    const ai = await generateJson(
      'You recommend optional visual study environments based only on user-chosen mood and preferences. Return valid JSON only.',
      prompt,
      { userId: req.userId, taskKey: 'generalAssistant', temperature: 0.3 }
    );

    if (ai?.environmentId && VALID_ENVIRONMENTS.includes(ai.environmentId) && ai.reason) {
      return res.json({
        success: true,
        data: {
          recommendation: {
            environmentId: ai.environmentId,
            soundMix: base.soundMix,
            accentColor: base.accentColor,
            reason: ai.reason,
            source: 'ai_assisted',
          },
        },
      });
    }
  } catch {
    // Clean fallback
  }

  res.json({
    success: true,
    data: {
      recommendation: {
        ...base,
        source: 'preference_matched',
      },
    },
  });
});

/**
 * POST /api/environments/surprise
 * "Surprise Me" picks a curated atmosphere + sound mix based on saved preferences & activity.
 */
router.post('/surprise', protect, async (req, res) => {
  try {
    const prefs = await getOrCreatePrefs(req.userId);
    const { currentActivity = 'dashboard' } = req.body || {};
    const candidates = VALID_ENVIRONMENTS.filter((id) => id !== prefs.activeEnvironmentId);
    const pick = candidates[Math.floor(Math.random() * candidates.length)] || 'arctic_aurora';

    const curatedMixes = {
      mountain_escape: { soundMix: { rain: 0.45, forest: 0.3 }, accentColor: '#a78bfa' },
      ocean_world: { soundMix: { ocean: 0.65 }, accentColor: '#38bdf8' },
      enchanted_forest: { soundMix: { forest: 0.6, rain: 0.25 }, accentColor: '#34d399' },
      rainy_window: { soundMix: { rain: 0.7, lofi: 0.3 }, accentColor: '#60a5fa' },
      cosmic_universe: { soundMix: { brown_noise: 0.4, lofi: 0.35 }, accentColor: '#818cf8' },
      cyberpunk_city: { soundMix: { lofi: 0.6, rain: 0.25 }, accentColor: '#22d3ee' },
      arctic_aurora: { soundMix: { ocean: 0.35, brown_noise: 0.3 }, accentColor: '#34d399' },
      zen_garden: { soundMix: { forest: 0.45 }, accentColor: '#10b981' },
      city_nights: { soundMix: { cafe: 0.45, lofi: 0.35 }, accentColor: '#818cf8' },
      cozy_library: { soundMix: { rain: 0.4, cafe: 0.35 }, accentColor: '#fbbf24' },
      desert_dunes: { soundMix: { brown_noise: 0.5 }, accentColor: '#f59e0b' },
      cloud_kingdom: { soundMix: { ocean: 0.3, lofi: 0.35 }, accentColor: '#f472b6' },
    };

    const pairing = curatedMixes[pick] || { soundMix: { rain: 0.4 }, accentColor: '#38bdf8' };

    res.json({
      success: true,
      data: {
        surprise: {
          environmentId: pick,
          soundMix: pairing.soundMix,
          accentColor: pairing.accentColor,
          reason: `Curated for your ${currentActivity} session.`,
        },
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: "Environment request failed." });
  }
});

export default router;
