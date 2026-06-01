import bcrypt from 'bcryptjs';
import { DataTypes, Model, type Optional } from 'sequelize';
import { buildWhere, createFindByIdQuery, createFindOneQuery, createFindQuery, wrapRecord } from './compat.js';
import { sequelize } from './connection.js';

// --- User ---
interface UserAttributes {
  id: number;
  name: string;
  email: string;
  password: string;
  xp: number;
  streak: number;
  lastActiveDate: Date | null;
  totalSessions: number;
  totalMinutes: number;
  currentMood: string;
  weeklyGoalMinutes: number;
  sleepTherapyMinutes: number;
  createdAt?: Date;
  updatedAt?: Date;
}

type UserCreation = Optional<
  UserAttributes,
  | 'id'
  | 'xp'
  | 'streak'
  | 'lastActiveDate'
  | 'totalSessions'
  | 'totalMinutes'
  | 'currentMood'
  | 'weeklyGoalMinutes'
  | 'sleepTherapyMinutes'
>;

class UserRecord extends Model<UserAttributes, UserCreation> implements UserAttributes {
  declare id: number;
  declare name: string;
  declare email: string;
  declare password: string;
  declare xp: number;
  declare streak: number;
  declare lastActiveDate: Date | null;
  declare totalSessions: number;
  declare totalMinutes: number;
  declare currentMood: string;
  declare weeklyGoalMinutes: number;
  declare sleepTherapyMinutes: number;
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
  wrapped.comparePassword = (password: string) => user!.comparePassword(password);
  return wrapped as typeof wrapped & { comparePassword: (password: string) => Promise<boolean> };
};

export const User = {
  findOne(filter: { email: string }) {
    return UserRecord.findOne({
      where: { email: String(filter.email).toLowerCase() },
    }).then(wrapUser);
  },
  findById(id: string | number) {
    return createFindByIdQuery(UserRecord, id);
  },
  async create(data: { name: string; email: string; password: string }) {
    const user = await UserRecord.create({
      name: data.name,
      email: data.email.toLowerCase(),
      password: data.password,
    });
    return wrapUser(user)!;
  },
};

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
class MoodEntryRecord extends Model {
  declare id: number;
  declare userId: number;
  declare mood: string;
  declare stressLevel: number;
  declare source: string;
  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;
}

MoodEntryRecord.init(
  {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    userId: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    mood: {
      type: DataTypes.ENUM('happy', 'calm', 'stressed', 'anxious', 'sad', 'focused', 'neutral'),
      allowNull: false,
    },
    stressLevel: { type: DataTypes.TINYINT.UNSIGNED, defaultValue: 5 },
    source: { type: DataTypes.STRING(50), defaultValue: 'manual' },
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
