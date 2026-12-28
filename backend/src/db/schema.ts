import bcrypt from 'bcryptjs';
import { DataTypes, Model, Op, type Optional } from 'sequelize';
import { buildWhere, createFindByIdQuery, createFindOneQuery, createFindQuery, wrapRecord } from './compat.js';
import { sequelize } from './connection.js';

// --- User ---
interface UserAttributes {
  id: number;
  name: string;
  email: string;
  password: string;
  isVerified: boolean;
  otp: string | null;
  otpExpires: Date | null;
  otpLastSentAt: Date | null;
  xp: number;
  streak: number;
  lastActiveDate: Date | null;
  totalSessions: number;
  totalMinutes: number;
  currentMood: string;
  weeklyGoalMinutes: number;
  sleepTherapyMinutes: number;
  passwordChangedAt: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
}

type UserCreation = Optional<
  UserAttributes,
  | 'id'
  | 'isVerified'
  | 'otp'
  | 'otpExpires'
  | 'otpLastSentAt'
  | 'xp'
  | 'streak'
  | 'lastActiveDate'
  | 'totalSessions'
  | 'totalMinutes'
  | 'currentMood'
  | 'weeklyGoalMinutes'
  | 'sleepTherapyMinutes'
  | 'passwordChangedAt'
>;

class UserRecord extends Model<UserAttributes, UserCreation> implements UserAttributes {
  declare id: number;
  declare name: string;
  declare email: string;
  declare password: string;
  declare isVerified: boolean;
  declare otp: string | null;
  declare otpExpires: Date | null;
  declare otpLastSentAt: Date | null;
  declare xp: number;
  declare streak: number;
  declare lastActiveDate: Date | null;
  declare totalSessions: number;
  declare totalMinutes: number;
  declare currentMood: string;
  declare weeklyGoalMinutes: number;
  declare sleepTherapyMinutes: number;
  declare passwordChangedAt: Date | null;
  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;

  async comparePassword(candidatePassword: string): Promise<boolean> {
    return bcrypt.compare(candidatePassword, this.password);
  }
}

UserRecord.init(
  {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    name: { type: DataTypes.STRING(120), allowNull: false },
    email: { type: DataTypes.STRING(255), allowNull: false, unique: true },
    password: { type: DataTypes.STRING(255), allowNull: false },
    isVerified: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    otp: { type: DataTypes.STRING(6), allowNull: true },
    otpExpires: { type: DataTypes.DATE, allowNull: true },
    otpLastSentAt: { type: DataTypes.DATE, allowNull: true },
    xp: { type: DataTypes.INTEGER.UNSIGNED, defaultValue: 0 },
    streak: { type: DataTypes.INTEGER.UNSIGNED, defaultValue: 0 },
    lastActiveDate: { type: DataTypes.DATE, allowNull: true },
    totalSessions: { type: DataTypes.INTEGER.UNSIGNED, defaultValue: 0 },
    totalMinutes: { type: DataTypes.INTEGER.UNSIGNED, defaultValue: 0 },
    currentMood: {
      type: DataTypes.ENUM('calm', 'stressed', 'happy', 'focused', 'anxious', 'sad'),
      defaultValue: 'calm',
    },
    weeklyGoalMinutes: { type: DataTypes.INTEGER.UNSIGNED, defaultValue: 300 },
    sleepTherapyMinutes: { type: DataTypes.INTEGER.UNSIGNED, defaultValue: 0 },
    passwordChangedAt: { type: DataTypes.DATE, allowNull: true },
  },
  {
    sequelize,
    tableName: 'users',
    hooks: {
      beforeCreate: async (user) => {
        user.password = await bcrypt.hash(user.password, 12);
      },
      beforeUpdate: async (user) => {
        if (user.changed('password')) {
          user.password = await bcrypt.hash(user.password, 12);
        }
      },
    },
  }
);

const wrapUser = (user: UserRecord | null) => {
  const wrapped = wrapRecord(user);
  if (!wrapped) return null;
  // Bind before assigning — wrapped is the same object as user (shadowing causes infinite recursion).
  const comparePassword = UserRecord.prototype.comparePassword.bind(user!);
  wrapped.comparePassword = comparePassword;
  return wrapped as typeof wrapped & { comparePassword: (password: string) => Promise<boolean> };
};

export const User = {
  findOne(filter: { email: string }, options?: { transaction?: import('sequelize').Transaction }) {
    return UserRecord.findOne({
      where: { email: String(filter.email).toLowerCase() },
      ...(options?.transaction ? { transaction: options.transaction } : {}),
    }).then(wrapUser);
  },
  findById(id: string | number) {
    return createFindByIdQuery(UserRecord, id);
  },
  async create(
    data: {
      name: string;
      email: string;
      password: string;
      isVerified?: boolean;
      otp?: string | null;
      otpExpires?: Date | null;
      otpLastSentAt?: Date | null;
    },
    options?: { transaction?: import('sequelize').Transaction }
  ) {
    const user = await UserRecord.create(
      {
        name: data.name,
        email: data.email.toLowerCase(),
        password: data.password,
        isVerified: data.isVerified ?? false,
        otp: data.otp ?? null,
        otpExpires: data.otpExpires ?? null,
        otpLastSentAt: data.otpLastSentAt ?? null,
      },
      options?.transaction ? { transaction: options.transaction } : undefined
    );
    return wrapUser(user)!;
  },
};

export { UserRecord };

// --- FocusSession ---
class FocusSessionRecord extends Model {
  declare id: number;
  declare userId: number;
  declare currentState: string;
  declare interactionCount: number;
  declare duration: number;
  declare xpEarned: number;
  declare mood: string;
  declare endedAt: Date | null;
  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;
}

FocusSessionRecord.init(
  {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    userId: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    currentState: {
      type: DataTypes.ENUM('focused', 'tired', 'overloaded'),
      defaultValue: 'focused',
    },
    interactionCount: { type: DataTypes.INTEGER.UNSIGNED, defaultValue: 0 },
    duration: { type: DataTypes.INTEGER.UNSIGNED, defaultValue: 0 },
    xpEarned: { type: DataTypes.INTEGER.UNSIGNED, defaultValue: 0 },
    mood: { type: DataTypes.STRING(50), defaultValue: 'neutral' },
    endedAt: { type: DataTypes.DATE, allowNull: true },
  },
  { sequelize, tableName: 'focus_sessions', indexes: [{ fields: ['userId', 'createdAt'] }] }
);

export const FocusSession = {
  create(data: Record<string, unknown>) {
    return FocusSessionRecord.create(data).then((row) => wrapRecord(row)!);
  },
  findOne(filter: Record<string, unknown>) {
    return createFindOneQuery(FocusSessionRecord, filter);
  },
  find(filter: Record<string, unknown> = {}) {
    return createFindQuery(FocusSessionRecord, filter);
  },
};

// --- FocusModeSession ---
class FocusModeSessionRecord extends Model {
  declare id: number;
  declare userId: number;
  declare mode: string;
  declare duration: number;
  declare completed: boolean;
  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;
}

FocusModeSessionRecord.init(
  {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    userId: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    mode: {
      type: DataTypes.ENUM('deep_focus', 'calm_mind', 'stress_relief'),
      allowNull: false,
    },
    duration: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    completed: { type: DataTypes.BOOLEAN, defaultValue: false },
  },
  { sequelize, tableName: 'focus_mode_sessions', indexes: [{ fields: ['userId', 'createdAt'] }] }
);

export const FocusModeSession = {
  create(data: Record<string, unknown>) {
    return FocusModeSessionRecord.create(data).then((row) => wrapRecord(row)!);
  },
  findOne(filter: Record<string, unknown>) {
    return createFindOneQuery(FocusModeSessionRecord, filter);
  },
  find(filter: Record<string, unknown> = {}) {
    return createFindQuery(FocusModeSessionRecord, filter);
  },
  async countDocuments(filter: Record<string, unknown>) {
    return FocusModeSessionRecord.count({ where: buildWhere(filter) });
  },
};

// --- MoodEntry ---
export class MoodEntryRecord extends Model {
  declare id: number;
  declare userId: number;
  declare mood: string;
  declare stressLevel: number;
  declare energyLevel: number;
  declare journal: string | null;
  declare notes: string | null;
  declare aiAnalysis: string | null;
  declare source: string;
  declare confidence: number | null;
  declare userFeedback: string | null;
  declare userCorrectedMood: string | null;
  declare feedbackNotes: string | null;
  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;
}

MoodEntryRecord.init(
  {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    userId: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    mood: {
      type: DataTypes.STRING(50),
      allowNull: false,
    },
    stressLevel: { type: DataTypes.TINYINT.UNSIGNED, defaultValue: 5 },
    energyLevel: { type: DataTypes.TINYINT.UNSIGNED, defaultValue: 5 },
    journal: { type: DataTypes.TEXT, allowNull: true },
    notes: { type: DataTypes.TEXT, allowNull: true },
    aiAnalysis: { type: DataTypes.TEXT('long'), allowNull: true },
    source: { type: DataTypes.STRING(50), defaultValue: 'ai_detection' },
    confidence: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true, defaultValue: 75 },
    userFeedback: { type: DataTypes.STRING(50), allowNull: true, defaultValue: 'pending' },
    userCorrectedMood: { type: DataTypes.STRING(50), allowNull: true },
    feedbackNotes: { type: DataTypes.TEXT, allowNull: true },
  },
  { sequelize, tableName: 'mood_entries', indexes: [{ fields: ['userId', 'createdAt'] }] }
);

export const MoodEntry = {
  create(data: Record<string, unknown>) {
    return MoodEntryRecord.create(data).then((row) => wrapRecord(row)!);
  },
  find(filter: Record<string, unknown> = {}) {
    return createFindQuery(MoodEntryRecord, filter);
  },
  findById(id: number | string) {
    return createFindByIdQuery(MoodEntryRecord, id);
  },
  findOne(filter: Record<string, unknown> = {}) {
    return createFindOneQuery(MoodEntryRecord, filter);
  },
  findByIdAndUpdate(id: number | string, data: Record<string, unknown>) {
    return MoodEntryRecord.update(data, { where: { id: Number(id) } }).then(() =>
      MoodEntryRecord.findByPk(Number(id)).then((row) => (row ? wrapRecord(row) : null))
    );
  },
  findByIdAndDelete(id: number | string) {
    return MoodEntryRecord.destroy({ where: { id: Number(id) } });
  },
};

// --- Reflection ---
class ReflectionRecord extends Model {
  declare id: number;
  declare userId: number;
  declare summary: string;
  declare mood: string;
  declare emotionalState: string;
  declare stressLevel: number;
  declare positiveObservations: string[];
  declare recommendations: string[];
  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;
}

ReflectionRecord.init(
  {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    userId: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    summary: { type: DataTypes.TEXT, allowNull: false },
    mood: {
      type: DataTypes.ENUM('happy', 'calm', 'stressed', 'anxious', 'sad', 'focused', 'neutral'),
      defaultValue: 'neutral',
    },
    emotionalState: { type: DataTypes.STRING(255), defaultValue: '' },
    stressLevel: { type: DataTypes.TINYINT.UNSIGNED, defaultValue: 5 },
    positiveObservations: { type: DataTypes.JSON, defaultValue: [] },
    recommendations: { type: DataTypes.JSON, defaultValue: [] },
  },
  { sequelize, tableName: 'reflections', indexes: [{ fields: ['userId', 'createdAt'] }] }
);

export const Reflection = {
  create(data: Record<string, unknown>) {
    return ReflectionRecord.create(data).then((row) => wrapRecord(row)!);
  },
  find(filter: Record<string, unknown> = {}) {
    return createFindQuery(ReflectionRecord, filter);
  },
};

// --- Achievement ---
class AchievementRecord extends Model {
  declare id: number;
  declare userId: number;
  declare badge: string;
  declare streak: number;
  declare xp: number;
  declare unlockedAt: Date;
  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;
}

AchievementRecord.init(
  {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    userId: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    badge: { type: DataTypes.STRING(100), allowNull: false },
    streak: { type: DataTypes.INTEGER.UNSIGNED, defaultValue: 0 },
    xp: { type: DataTypes.INTEGER.UNSIGNED, defaultValue: 0 },
    unlockedAt: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
  },
  {
    sequelize,
    tableName: 'achievements',
    indexes: [{ unique: true, fields: ['userId', 'badge'] }],
  }
);

export const Achievement = {
  create(data: Record<string, unknown>) {
    return AchievementRecord.create(data).then((row) => wrapRecord(row)!);
  },
  findOne(filter: Record<string, unknown>) {
    return createFindOneQuery(AchievementRecord, filter);
  },
  find(filter: Record<string, unknown> = {}) {
    return createFindQuery(AchievementRecord, filter);
  },
};

// --- SleepSession ---
class SleepSessionRecord extends Model {
  declare id: number;
  declare userId: number;
  declare duration: number;
  declare completed: boolean;
  declare soundType: string;
  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;
}

SleepSessionRecord.init(
  {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    userId: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    duration: { type: DataTypes.INTEGER.UNSIGNED, defaultValue: 0 },
    completed: { type: DataTypes.BOOLEAN, defaultValue: false },
    soundType: { type: DataTypes.STRING(50), defaultValue: 'rain' },
  },
  { sequelize, tableName: 'sleep_sessions', indexes: [{ fields: ['userId', 'createdAt'] }] }
);

export const SleepSession = {
  create(data: Record<string, unknown>) {
    return SleepSessionRecord.create(data).then((row) => wrapRecord(row)!);
  },
  findOne(filter: Record<string, unknown>) {
    return createFindOneQuery(SleepSessionRecord, filter);
  },
  find(filter: Record<string, unknown> = {}) {
    return createFindQuery(SleepSessionRecord, filter);
  },
  async countDocuments(filter: Record<string, unknown>) {
    return SleepSessionRecord.count({ where: buildWhere(filter) });
  },
};

// --- VoiceAnalysis ---
class VoiceAnalysisRecord extends Model {
  declare id: number;
  declare userId: number;
  declare emotion: string;
  declare confidence: number;
  declare scores: {
    stress: number;
    sadness: number;
    calmness: number;
    energy: number;
  };
  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;
}

VoiceAnalysisRecord.init(
  {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    userId: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    emotion: {
      type: DataTypes.ENUM('stress', 'sadness', 'calmness', 'energy', 'neutral'),
      allowNull: false,
    },
    confidence: { type: DataTypes.FLOAT, defaultValue: 0.5 },
    scores: {
      type: DataTypes.JSON,
      defaultValue: { stress: 0, sadness: 0, calmness: 0, energy: 0 },
    },
  },
  { sequelize, tableName: 'voice_analyses', indexes: [{ fields: ['userId', 'createdAt'] }] }
);

export const VoiceAnalysis = {
  create(data: Record<string, unknown>) {
    return VoiceAnalysisRecord.create(data).then((row) => wrapRecord(row)!);
  },
  findOne(filter: Record<string, unknown>) {
    return createFindOneQuery(VoiceAnalysisRecord, filter);
  },
  find(filter: Record<string, unknown> = {}) {
    return createFindQuery(VoiceAnalysisRecord, filter);
  },
};

// --- StudySession (Study Mode — separate from Mental Wellness) ---
const STUDY_MODES = [
  'doubt_solver',
  'notes',
  'quiz',
  'planner',
  'study_focus',
] as const;

class StudySessionRecord extends Model {
  declare id: number;
  declare userId: number;
  declare mode: string;
  declare topic: string;
  declare content: Record<string, unknown>;
  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;
}

StudySessionRecord.init(
  {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    userId: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    mode: {
      type: DataTypes.ENUM(...STUDY_MODES),
      allowNull: false,
    },
    topic: { type: DataTypes.STRING(500), allowNull: false, defaultValue: '' },
    content: { type: DataTypes.JSON, allowNull: false, defaultValue: {} },
  },
  { sequelize, tableName: 'study_sessions', indexes: [{ fields: ['userId', 'mode', 'createdAt'] }] }
);

export const StudySession = {
  create(data: Record<string, unknown>) {
    return StudySessionRecord.create(data).then((row) => wrapRecord(row)!);
  },
  findOne(filter: Record<string, unknown>) {
    return createFindOneQuery(StudySessionRecord, filter);
  },
  find(filter: Record<string, unknown> = {}) {
    return createFindQuery(StudySessionRecord, filter);
  },
};

// --- StudyResource (uploaded PDF, PPT, DOCX, TXT) ---
export class StudyResourceRecord extends Model {
  declare id: number;
  declare userId: number;
  declare originalName: string;
  declare fileName: string;
  declare mimeType: string;
  declare fileType: string;
  declare fileSize: number;
  declare storagePath: string;
  declare extractedText: string;
  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;
}

StudyResourceRecord.init(
  {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    userId: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    originalName: { type: DataTypes.STRING(255), allowNull: false },
    fileName: { type: DataTypes.STRING(255), allowNull: false },
    mimeType: { type: DataTypes.STRING(120), allowNull: false },
    fileType: {
      type: DataTypes.ENUM('pdf', 'ppt', 'docx', 'txt'),
      allowNull: false,
    },
    fileSize: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 },
    storagePath: { type: DataTypes.STRING(500), allowNull: false },
    extractedText: { type: DataTypes.TEXT('long'), allowNull: false },
  },
  {
    sequelize,
    tableName: 'study_resources',
    indexes: [{ fields: ['userId', 'createdAt'] }],
    hooks: {
      beforeValidate: (record) => {
        if (record.extractedText === undefined || record.extractedText === null) {
          record.extractedText = '';
        }
      },
    },
  }
);

export const StudyResource = {
  create(data: Record<string, unknown>) {
    return StudyResourceRecord.create(data).then((row) => wrapRecord(row)!);
  },
  findOne(filter: Record<string, unknown>) {
    return createFindOneQuery(StudyResourceRecord, filter);
  },
  find(filter: Record<string, unknown> = {}) {
    return createFindQuery(StudyResourceRecord, filter);
  },
  findById(id: string | number) {
    return createFindByIdQuery(StudyResourceRecord, id);
  },
  async destroy(filter: Record<string, unknown>) {
    return StudyResourceRecord.destroy({ where: buildWhere(filter) });
  },
};

// --- StudyChatMessage ---
class StudyChatMessageRecord extends Model {
  declare id: number;
  declare userId: number;
  declare sessionId: string;
  declare role: 'user' | 'assistant';
  declare content: string;
  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;
}

StudyChatMessageRecord.init(
  {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    userId: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    sessionId: { type: DataTypes.STRING(120), allowNull: false },
    role: {
      type: DataTypes.ENUM('user', 'assistant'),
      allowNull: false,
    },
    content: { type: DataTypes.TEXT('long'), allowNull: false },
  },
  {
    sequelize,
    tableName: 'study_chat_messages',
    indexes: [{ fields: ['userId', 'sessionId', 'createdAt'] }],
  }
);

export const StudyChatMessage = {
  create(data: Record<string, unknown>) {
    return StudyChatMessageRecord.create(data).then((row) => wrapRecord(row)!);
  },
  find(filter: Record<string, unknown> = {}) {
    return createFindQuery(StudyChatMessageRecord, filter);
  },
};

export { StudyChatMessageRecord as StudyChatMessageModel };

// --- AIProvider (User-scoped modular AI providers) ---
class AIProviderRecord extends Model {
  declare id: number;
  declare userId: number;
  declare name: string;
  declare providerType: string;
  declare baseUrl: string;
  declare encryptedApiKey: string | null;
  declare executionMode: 'backend' | 'browser-direct';
  declare isDefault: boolean;
  declare status: 'connected' | 'disconnected' | 'error' | 'unknown';
  declare verifiedModelId: string | null;
  declare lastCheckedAt: Date | null;
  declare lastError: string | null;
  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;
}

AIProviderRecord.init(
  {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    userId: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: false,
      references: { model: 'users', key: 'id' },
      onDelete: 'CASCADE',
    },
    name: { type: DataTypes.STRING(120), allowNull: false },
    providerType: {
      type: DataTypes.STRING(50),
      allowNull: false,
      defaultValue: 'nvidia-nemotron',
    },
    baseUrl: { type: DataTypes.STRING(500), allowNull: false },
    encryptedApiKey: { type: DataTypes.TEXT, allowNull: true },
    executionMode: {
      type: DataTypes.ENUM('backend', 'browser-direct'),
      allowNull: false,
      defaultValue: 'backend',
    },
    isDefault: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    status: {
      type: DataTypes.ENUM('connected', 'disconnected', 'error', 'unknown'),
      allowNull: false,
      defaultValue: 'unknown',
    },
    verifiedModelId: { type: DataTypes.STRING(180), allowNull: true },
    lastCheckedAt: { type: DataTypes.DATE, allowNull: true },
    lastError: { type: DataTypes.STRING(500), allowNull: true },
  },
  {
    sequelize,
    tableName: 'ai_providers',
    indexes: [{ fields: ['userId', 'providerType'] }, { fields: ['userId', 'isDefault'] }],
  }
);

export const AIProvider = {
  create(data: Record<string, unknown>) {
    return AIProviderRecord.create(data).then((row) => wrapRecord(row)!);
  },
  findOne(filter: Record<string, unknown>) {
    return createFindOneQuery(AIProviderRecord, filter);
  },
  find(filter: Record<string, unknown> = {}) {
    return createFindQuery(AIProviderRecord, filter);
  },
  findById(id: string | number) {
    return createFindByIdQuery(AIProviderRecord, id);
  },
  async updateMany(filter: Record<string, unknown>, data: Record<string, unknown>) {
    return AIProviderRecord.update(data, { where: buildWhere(filter) });
  },
  async destroy(filter: Record<string, unknown>) {
    return AIProviderRecord.destroy({ where: buildWhere(filter) });
  },
};

// --- AIModel (Per-provider discovered or configured models with capabilities) ---
class AIModelRecord extends Model {
  declare id: number;
  declare userId: number;
  declare providerId: number;
  declare modelId: string;
  declare displayName: string;
  declare capabilities: Record<string, unknown>;
  declare contextLength: number;
  declare isAvailable: boolean;
  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;
}

AIModelRecord.init(
  {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    userId: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: false,
      references: { model: 'users', key: 'id' },
      onDelete: 'CASCADE',
    },
    providerId: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: false,
      references: { model: 'ai_providers', key: 'id' },
      onDelete: 'CASCADE',
    },
    modelId: { type: DataTypes.STRING(180), allowNull: false },
    displayName: { type: DataTypes.STRING(180), allowNull: false },
    capabilities: {
      type: DataTypes.JSON,
      allowNull: false,
      defaultValue: {
        textGeneration: true,
        imageUnderstanding: false,
        documentProcessing: true,
        structuredOutput: true,
        toolCalling: false,
      },
    },
    contextLength: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 8192 },
    isAvailable: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  },
  {
    sequelize,
    tableName: 'ai_models',
    indexes: [{ fields: ['userId', 'providerId'] }],
  }
);

export const AIModel = {
  create(data: Record<string, unknown>) {
    return AIModelRecord.create(data).then((row) => wrapRecord(row)!);
  },
  findOne(filter: Record<string, unknown>) {
    return createFindOneQuery(AIModelRecord, filter);
  },
  find(filter: Record<string, unknown> = {}) {
    return createFindQuery(AIModelRecord, filter);
  },
  findById(id: string | number) {
    return createFindByIdQuery(AIModelRecord, id);
  },
  async destroy(filter: Record<string, unknown>) {
    return AIModelRecord.destroy({ where: buildWhere(filter) });
  },
};

// --- UserAISettings (Task-based model routing, Cloud/Local/Auto mode, quotas & privacy) ---
class UserAISettingRecord extends Model {
  declare id: number;
  declare userId: number;
  declare aiMode: string;
  declare allowCloudForPrivateDocs: boolean;
  declare onboardingCompleted: boolean;
  declare dailyRequestLimit: number;
  declare taskRouting: Record<string, unknown>;
  declare allowFallback: boolean;
  declare requestTimeoutMs: number;
  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;
}

UserAISettingRecord.init(
  {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    userId: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: false,
      unique: true,
      references: { model: 'users', key: 'id' },
      onDelete: 'CASCADE',
    },
    aiMode: { type: DataTypes.STRING(16), allowNull: false, defaultValue: 'auto' },
    allowCloudForPrivateDocs: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    onboardingCompleted: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    dailyRequestLimit: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 100 },
    taskRouting: {
      type: DataTypes.JSON,
      allowNull: false,
      defaultValue: {
        generalAssistant: { providerId: null, modelId: 'nemotron-mini:4b' },
        studyAssistant: { providerId: null, modelId: 'nemotron-mini:4b' },
        documentAnalysis: { providerId: null, modelId: 'nemotron-mini:4b' },
        wellnessJournal: { providerId: null, modelId: 'nemotron-mini:4b' },
        facialExplanations: { providerId: null, modelId: 'nemotron-mini:4b' },
      },
    },
    allowFallback: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    requestTimeoutMs: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 45000 },
  },
  {
    sequelize,
    tableName: 'user_ai_settings',
    indexes: [{ unique: true, fields: ['userId'] }],
  }
);

// Probe the remote model before entering this transaction. A failed catalog
// write must never leave a partial provider or replace a working default.
export async function registerProvider(
  provider: Record<string, unknown> & { userId: number },
  models: Record<string, unknown>[],
  tasks: string[],
  modelId: string
) {
  return sequelize.transaction(async transaction => {
    const { userId } = provider;
    await UserRecord.findByPk(userId, { attributes: ['id'], transaction, lock: true });
    const created = await AIProviderRecord.create(provider, { transaction });
    const savedModels = [];
    for (const model of models) {
      savedModels.push(await AIModelRecord.create(
        { ...model, userId, providerId: created.id }, { transaction }
      ));
    }
    if (created.isDefault) {
      await AIProviderRecord.update({ isDefault: false }, {
        where: { userId, id: { [Op.ne]: created.id } }, transaction,
      });
      const settings = await UserAISettingRecord.findOne({ where: { userId }, transaction, lock: true });
      const taskRouting = { ...settings?.taskRouting };
      for (const task of tasks) taskRouting[task] = { providerId: created.id, modelId };
      if (settings) {
        settings.taskRouting = taskRouting;
        await settings.save({ transaction });
      } else {
        await UserAISettingRecord.create({
          userId, taskRouting, allowFallback: false, requestTimeoutMs: 45000,
        }, { transaction });
      }
    }
    return { created, savedModels };
  });
}

export const UserAISetting = {
  create(data: Record<string, unknown>) {
    return UserAISettingRecord.create(data).then((row) => wrapRecord(row)!);
  },
  findOne(filter: Record<string, unknown>) {
    return createFindOneQuery(UserAISettingRecord, filter);
  },
};

// --- StudyPlan (Persistent Study Planner tasks per user) ---
class StudyPlanRecord extends Model {
  declare id: number;
  declare userId: number;
  declare title: string;
  declare subject: string;
  declare scheduledDate: string;
  declare durationMinutes: number;
  declare priority: 'low' | 'medium' | 'high';
  declare status: 'planned' | 'in_progress' | 'completed';
  declare notes: string;
  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;
}

StudyPlanRecord.init(
  {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    userId: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: false,
      references: { model: 'users', key: 'id' },
      onDelete: 'CASCADE',
    },
    title: { type: DataTypes.STRING(200), allowNull: false },
    subject: { type: DataTypes.STRING(120), allowNull: false, defaultValue: 'General' },
    scheduledDate: { type: DataTypes.STRING(32), allowNull: false },
    durationMinutes: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 45 },
    priority: { type: DataTypes.ENUM('low', 'medium', 'high'), allowNull: false, defaultValue: 'medium' },
    status: { type: DataTypes.ENUM('planned', 'in_progress', 'completed'), allowNull: false, defaultValue: 'planned' },
    notes: { type: DataTypes.TEXT, allowNull: false, defaultValue: '' },
  },
  {
    sequelize,
    tableName: 'study_plans',
    indexes: [{ fields: ['userId', 'scheduledDate'] }, { fields: ['userId', 'status'] }],
  }
);

export const StudyPlan = {
  create(data: Record<string, unknown>) {
    return StudyPlanRecord.create(data).then((row) => wrapRecord(row)!);
  },
  findOne(filter: Record<string, unknown>) {
    return createFindOneQuery(StudyPlanRecord, filter);
  },
  find(filter: Record<string, unknown> = {}) {
    return createFindQuery(StudyPlanRecord, filter);
  },
  findById(id: string | number) {
    return createFindByIdQuery(StudyPlanRecord, id);
  },
  async destroy(filter: Record<string, unknown>) {
    return StudyPlanRecord.destroy({ where: buildWhere(filter) });
  },
};

// --- JournalEntry, MoodInsight & FacialAnalysisSession ---
class JournalEntryRecord extends Model {
  declare id: number;
  declare userId: number;
  declare content: string;
  declare contextNotes: string;
  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;
}

JournalEntryRecord.init(
  {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    userId: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: false,
      references: { model: 'users', key: 'id' },
      onDelete: 'CASCADE',
    },
    content: { type: DataTypes.TEXT('long'), allowNull: false },
    contextNotes: { type: DataTypes.TEXT, allowNull: false, defaultValue: '' },
  },
  { sequelize, tableName: 'journal_entries', indexes: [{ fields: ['userId', 'createdAt'] }] }
);

export const JournalEntry = {
  create(data: Record<string, unknown>) {
    return JournalEntryRecord.create(data).then((row) => wrapRecord(row)!);
  },
  find(filter: Record<string, unknown> = {}) {
    return createFindQuery(JournalEntryRecord, filter);
  },
};

class MoodInsightRecord extends Model {
  declare id: number;
  declare userId: number;
  declare moodEntryId: number | null;
  declare providerUsed: string;
  declare modelUsed: string;
  declare themes: unknown;
  declare summary: string;
  declare readonly createdAt: Date;
}

MoodInsightRecord.init(
  {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    userId: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: false,
      references: { model: 'users', key: 'id' },
      onDelete: 'CASCADE',
    },
    moodEntryId: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
    providerUsed: { type: DataTypes.STRING(80), allowNull: false, defaultValue: 'nvidia-nemotron' },
    modelUsed: { type: DataTypes.STRING(120), allowNull: false, defaultValue: 'nemotron-mini:4b' },
    themes: { type: DataTypes.JSON, allowNull: true },
    summary: { type: DataTypes.TEXT, allowNull: false, defaultValue: '' },
  },
  { sequelize, tableName: 'mood_insights', indexes: [{ fields: ['userId', 'createdAt'] }] }
);

export const MoodInsight = {
  create(data: Record<string, unknown>) {
    return MoodInsightRecord.create(data).then((row) => wrapRecord(row)!);
  },
  find(filter: Record<string, unknown> = {}) {
    return createFindQuery(MoodInsightRecord, filter);
  },
};

class FacialAnalysisSessionRecord extends Model {
  declare id: number;
  declare userId: number;
  declare moodEntryId: number | null;
  declare cameraFps: number;
  declare processingFps: number;
  declare lightingQuality: string;
  declare reliable: boolean;
  declare microMovementCount: number;
  declare macroMovementCount: number;
  declare observedMovements: unknown;
  declare headPoseSummary: unknown;
  declare readonly createdAt: Date;
}

FacialAnalysisSessionRecord.init(
  {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    userId: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: false,
      references: { model: 'users', key: 'id' },
      onDelete: 'CASCADE',
    },
    moodEntryId: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
    cameraFps: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 },
    processingFps: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 },
    lightingQuality: { type: DataTypes.STRING(64), allowNull: false, defaultValue: 'Unknown' },
    reliable: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    microMovementCount: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 },
    macroMovementCount: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 },
    observedMovements: { type: DataTypes.JSON, allowNull: true },
    headPoseSummary: { type: DataTypes.JSON, allowNull: true },
  },
  { sequelize, tableName: 'facial_analysis_sessions', indexes: [{ fields: ['userId', 'createdAt'] }] }
);

export const FacialAnalysisSession = {
  create(data: Record<string, unknown>) {
    return FacialAnalysisSessionRecord.create(data).then((row) => wrapRecord(row)!);
  },
  find(filter: Record<string, unknown> = {}) {
    return createFindQuery(FacialAnalysisSessionRecord, filter);
  },
};

// --- UserEnvironmentPreference & EnvironmentPreset (Living Environments) ---
class UserEnvironmentPreferenceRecord extends Model {
  declare id: number;
  declare userId: number;
  declare activeEnvironmentId: string;
  declare customBackgroundUrl: string | null;
  declare isAnimated: boolean;
  declare brightness: number;
  declare animationIntensity: number;
  declare accentColor: string;
  declare particlesEnabled: boolean;
  declare ambientAudioEnabled: boolean;
  declare soundMix: Record<string, number>;
  declare contextAwareEnabled: boolean;
  declare contextEnvironments: Record<string, string>;
  declare aiAutoRecommend: boolean;
  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;
}

UserEnvironmentPreferenceRecord.init(
  {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    userId: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: false,
      unique: true,
      references: { model: 'users', key: 'id' },
      onDelete: 'CASCADE',
    },
    activeEnvironmentId: { type: DataTypes.STRING(64), allowNull: false, defaultValue: 'cosmic_universe' },
    customBackgroundUrl: { type: DataTypes.STRING(500), allowNull: true },
    isAnimated: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    brightness: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0.9 },
    animationIntensity: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0.75 },
    accentColor: { type: DataTypes.STRING(32), allowNull: false, defaultValue: '#38bdf8' },
    particlesEnabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    ambientAudioEnabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    soundMix: { type: DataTypes.JSON, allowNull: false, defaultValue: {} },
    contextAwareEnabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    contextEnvironments: {
      type: DataTypes.JSON,
      allowNull: false,
      defaultValue: {
        dashboard: 'cosmic_universe',
        study: 'cozy_library',
        focus: 'rainy_window',
        vision: 'cyberpunk_city',
        journal: 'zen_garden',
      },
    },
    aiAutoRecommend: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  },
  {
    sequelize,
    tableName: 'user_environment_preferences',
    indexes: [{ unique: true, fields: ['userId'] }],
  }
);

export const UserEnvironmentPreference = {
  create(data: Record<string, unknown>) {
    return UserEnvironmentPreferenceRecord.create(data).then((row) => wrapRecord(row)!);
  },
  findOne(filter: Record<string, unknown>) {
    return createFindOneQuery(UserEnvironmentPreferenceRecord, filter);
  },
};

class EnvironmentPresetRecord extends Model {
  declare id: number;
  declare userId: number;
  declare name: string;
  declare config: Record<string, unknown>;
  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;
}

EnvironmentPresetRecord.init(
  {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    userId: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: false,
      references: { model: 'users', key: 'id' },
      onDelete: 'CASCADE',
    },
    name: { type: DataTypes.STRING(120), allowNull: false },
    config: { type: DataTypes.JSON, allowNull: false },
  },
  {
    sequelize,
    tableName: 'environment_presets',
    indexes: [{ fields: ['userId', 'createdAt'] }],
  }
);

export const EnvironmentPreset = {
  create(data: Record<string, unknown>) {
    return EnvironmentPresetRecord.create(data).then((row) => wrapRecord(row)!);
  },
  find(filter: Record<string, unknown> = {}) {
    return createFindQuery(EnvironmentPresetRecord, filter);
  },
  findOne(filter: Record<string, unknown>) {
    return createFindOneQuery(EnvironmentPresetRecord, filter);
  },
  async destroy(filter: Record<string, unknown>) {
    return EnvironmentPresetRecord.destroy({ where: buildWhere(filter) });
  },
};

// --- DeviceProfiles (Browser/Desktop hardware compatibility profile, user-editable & deletable) ---
class DeviceProfileRecord extends Model {
  declare id: number;
  declare userId: number;
  declare platform: string;
  declare osName: string;
  declare tier: string;
  declare cpuCores: number | null;
  declare approxMemoryGb: number | null;
  declare storageFreeGb: number | null;
  declare webglSupported: boolean;
  declare webgpuSupported: boolean;
  declare gpuName: string | null;
  declare gpuVramGb: number | null;
  declare gpuComputeReady: boolean;
  declare recommendedMode: string;
  declare assessmentNotes: Record<string, unknown>;
  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;
}

DeviceProfileRecord.init(
  {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    userId: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: false,
      unique: true,
      references: { model: 'users', key: 'id' },
      onDelete: 'CASCADE',
    },
    platform: { type: DataTypes.STRING(32), allowNull: false, defaultValue: 'web' },
    osName: { type: DataTypes.STRING(80), allowNull: false, defaultValue: 'Unknown' },
    tier: { type: DataTypes.STRING(24), allowNull: false, defaultValue: 'low-end' },
    cpuCores: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
    approxMemoryGb: { type: DataTypes.FLOAT, allowNull: true },
    storageFreeGb: { type: DataTypes.FLOAT, allowNull: true },
    webglSupported: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    webgpuSupported: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    gpuName: { type: DataTypes.STRING(180), allowNull: true },
    gpuVramGb: { type: DataTypes.FLOAT, allowNull: true },
    gpuComputeReady: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    recommendedMode: { type: DataTypes.STRING(24), allowNull: false, defaultValue: 'cloud' },
    assessmentNotes: { type: DataTypes.JSON, allowNull: false, defaultValue: {} },
  },
  {
    sequelize,
    tableName: 'device_profiles',
    indexes: [{ unique: true, fields: ['userId'] }],
  }
);

export const DeviceProfile = {
  create(data: Record<string, unknown>) {
    return DeviceProfileRecord.create(data).then((row) => wrapRecord(row)!);
  },
  findOne(filter: Record<string, unknown>) {
    return createFindOneQuery(DeviceProfileRecord, filter);
  },
  async destroy(filter: Record<string, unknown>) {
    return DeviceProfileRecord.destroy({ where: buildWhere(filter) });
  },
};

// --- LocalRuntimeInstallations (Detected/Managed Ollama, LM Studio, or Auralis runtime) ---
class LocalRuntimeInstallationRecord extends Model {
  declare id: number;
  declare userId: number;
  declare runtimeType: string;
  declare endpointUrl: string;
  declare version: string | null;
  declare status: string;
  declare lastVerifiedAt: Date | null;
  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;
}

LocalRuntimeInstallationRecord.init(
  {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    userId: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: false,
      references: { model: 'users', key: 'id' },
      onDelete: 'CASCADE',
    },
    runtimeType: { type: DataTypes.STRING(40), allowNull: false, defaultValue: 'ollama' },
    endpointUrl: { type: DataTypes.STRING(255), allowNull: false, defaultValue: 'http://127.0.0.1:11434' },
    version: { type: DataTypes.STRING(64), allowNull: true },
    status: { type: DataTypes.STRING(32), allowNull: false, defaultValue: 'not_detected' },
    lastVerifiedAt: { type: DataTypes.DATE, allowNull: true },
  },
  {
    sequelize,
    tableName: 'local_runtime_installations',
    indexes: [{ fields: ['userId', 'runtimeType'] }],
  }
);

export const LocalRuntimeInstallation = {
  create(data: Record<string, unknown>) {
    return LocalRuntimeInstallationRecord.create(data).then((row) => wrapRecord(row)!);
  },
  find(filter: Record<string, unknown> = {}) {
    return createFindQuery(LocalRuntimeInstallationRecord, filter);
  },
  findOne(filter: Record<string, unknown>) {
    return createFindOneQuery(LocalRuntimeInstallationRecord, filter);
  },
};

// --- ModelInstallations (Tracks optional local model download, verification & inference test) ---
class ModelInstallationRecord extends Model {
  declare id: number;
  declare userId: number;
  declare runtimeType: string;
  declare modelId: string;
  declare quantization: string | null;
  declare sizeGb: number;
  declare progressPct: number;
  declare status: string;
  declare verifiedDigest: string | null;
  declare errorMessage: string | null;
  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;
}

ModelInstallationRecord.init(
  {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    userId: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: false,
      references: { model: 'users', key: 'id' },
      onDelete: 'CASCADE',
    },
    runtimeType: { type: DataTypes.STRING(40), allowNull: false, defaultValue: 'ollama' },
    modelId: { type: DataTypes.STRING(160), allowNull: false },
    quantization: { type: DataTypes.STRING(32), allowNull: true },
    sizeGb: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 },
    progressPct: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 },
    status: { type: DataTypes.STRING(32), allowNull: false, defaultValue: 'pending' },
    verifiedDigest: { type: DataTypes.STRING(128), allowNull: true },
    errorMessage: { type: DataTypes.STRING(500), allowNull: true },
  },
  {
    sequelize,
    tableName: 'model_installations',
    indexes: [{ fields: ['userId', 'modelId'] }],
  }
);

export const ModelInstallation = {
  create(data: Record<string, unknown>) {
    return ModelInstallationRecord.create(data).then((row) => wrapRecord(row)!);
  },
  find(filter: Record<string, unknown> = {}) {
    return createFindQuery(ModelInstallationRecord, filter);
  },
  findOne(filter: Record<string, unknown>) {
    return createFindOneQuery(ModelInstallationRecord, filter);
  },
  async destroy(filter: Record<string, unknown>) {
    return ModelInstallationRecord.destroy({ where: buildWhere(filter) });
  },
};

// --- AIUsageRecords (Per-user usage, latency, estimated cost & audit log) ---
class AIUsageRecordModel extends Model {
  declare id: number;
  declare userId: number;
  declare taskKey: string;
  declare providerType: string;
  declare modelId: string;
  declare executionSource: string;
  declare promptTokens: number;
  declare completionTokens: number;
  declare estimatedCostUsd: number;
  declare latencyMs: number;
  declare success: boolean;
  declare fallbackUsed: boolean;
  declare readonly createdAt: Date;
}

AIUsageRecordModel.init(
  {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    userId: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: false,
      references: { model: 'users', key: 'id' },
      onDelete: 'CASCADE',
    },
    taskKey: { type: DataTypes.STRING(64), allowNull: false },
    providerType: { type: DataTypes.STRING(48), allowNull: false },
    modelId: { type: DataTypes.STRING(160), allowNull: false },
    executionSource: { type: DataTypes.STRING(16), allowNull: false, defaultValue: 'cloud' },
    promptTokens: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 },
    completionTokens: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 },
    estimatedCostUsd: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 },
    latencyMs: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 },
    success: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    fallbackUsed: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  },
  {
    sequelize,
    tableName: 'ai_usage_records',
    updatedAt: false,
    indexes: [{ fields: ['userId', 'createdAt'] }],
  }
);

export const AIUsageRecord = {
  create(data: Record<string, unknown>) {
    return AIUsageRecordModel.create(data).then((row) => wrapRecord(row)!);
  },
  find(filter: Record<string, unknown> = {}) {
    return createFindQuery(AIUsageRecordModel, filter);
  },
  async countSince(userId: number, since: Date) {
    return AIUsageRecordModel.count({
      where: {
        userId,
        createdAt: { [Op.gte]: since },
      },
    });
  },
};

// --- AIConnectionHistory (Initialization, inference verification & fallback audit trail) ---
class AIConnectionHistoryRecord extends Model {
  declare id: number;
  declare userId: number;
  declare eventType: string;
  declare source: string;
  declare providerName: string;
  declare modelId: string;
  declare status: string;
  declare detail: string | null;
  declare readonly createdAt: Date;
}

AIConnectionHistoryRecord.init(
  {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    userId: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: false,
      references: { model: 'users', key: 'id' },
      onDelete: 'CASCADE',
    },
    eventType: { type: DataTypes.STRING(48), allowNull: false },
    source: { type: DataTypes.STRING(16), allowNull: false, defaultValue: 'cloud' },
    providerName: { type: DataTypes.STRING(120), allowNull: false },
    modelId: { type: DataTypes.STRING(160), allowNull: false },
    status: { type: DataTypes.STRING(32), allowNull: false },
    detail: { type: DataTypes.STRING(500), allowNull: true },
  },
  {
    sequelize,
    tableName: 'ai_connection_history',
    updatedAt: false,
    indexes: [{ fields: ['userId', 'createdAt'] }],
  }
);

export const AIConnectionHistory = {
  create(data: Record<string, unknown>) {
    return AIConnectionHistoryRecord.create(data).then((row) => wrapRecord(row)!);
  },
  find(filter: Record<string, unknown> = {}) {
    return createFindQuery(AIConnectionHistoryRecord, filter);
  },
};

// --- AuthOtp (Hashed single-use Email OTPs for verification & password reset) ---
class AuthOtpRecord extends Model {
  declare id: number;
  declare userId: number;
  declare email: string;
  declare purpose: 'email_verification' | 'password_reset';
  declare otpHash: string;
  declare resetTokenHash: string | null;
  declare attempts: number;
  declare expiresAt: Date;
  declare consumedAt: Date | null;
  declare invalidatedAt: Date | null;
  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;
}

AuthOtpRecord.init(
  {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    userId: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: false,
      references: { model: 'users', key: 'id' },
      onDelete: 'CASCADE',
    },
    email: { type: DataTypes.STRING(255), allowNull: false },
    purpose: {
      type: DataTypes.ENUM('email_verification', 'password_reset'),
      allowNull: false,
      defaultValue: 'email_verification',
    },
    otpHash: { type: DataTypes.STRING(128), allowNull: false },
    resetTokenHash: { type: DataTypes.STRING(128), allowNull: true },
    attempts: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 },
    expiresAt: { type: DataTypes.DATE, allowNull: false },
    consumedAt: { type: DataTypes.DATE, allowNull: true },
    invalidatedAt: { type: DataTypes.DATE, allowNull: true },
  },
  {
    sequelize,
    tableName: 'auth_otps',
    indexes: [
      { fields: ['email', 'purpose', 'createdAt'] },
      { fields: ['userId', 'purpose'] },
    ],
  }
);

export const AuthOtp = {
  create(data: Record<string, unknown>, options?: { transaction?: import('sequelize').Transaction }) {
    return AuthOtpRecord.create(
      data,
      options?.transaction ? { transaction: options.transaction } : undefined
    ).then((row) => wrapRecord(row)!);
  },
  findOne(filter: Record<string, unknown>) {
    return createFindOneQuery(AuthOtpRecord, filter);
  },
  find(filter: Record<string, unknown> = {}) {
    return createFindQuery(AuthOtpRecord, filter);
  },
  async invalidateActive(
    email: string,
    purpose: 'email_verification' | 'password_reset',
    options?: { transaction?: import('sequelize').Transaction }
  ) {
    return AuthOtpRecord.update(
      { invalidatedAt: new Date() },
      {
        where: {
          email: String(email).trim().toLowerCase(),
          purpose,
          consumedAt: null,
          invalidatedAt: null,
        },
        ...(options?.transaction ? { transaction: options.transaction } : {}),
      }
    );
  },
};

export { AuthOtpRecord };


