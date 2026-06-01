import express from 'express';

import cors from 'cors';

import dotenv from 'dotenv';

import { connectDB, isDbConnected } from './config/db.js';

import authRoutes from '../routes/auth.js';

import sessionRoutes from '../routes/sessions.js';

import userRoutes from '../routes/user.js';

import focusRoutes from '../routes/focus.js';

import analyticsRoutes from '../routes/analytics.js';

import reflectionRoutes from '../routes/reflections.js';

import chatRoutes from '../routes/chat.js';

import voiceRoutes from '../routes/voice.js';

import aiRoutes from '../routes/ai.js';

import achievementRoutes from '../routes/achievements.js';

import sleepRoutes from '../routes/sleep.js';



dotenv.config();



const app = express();

const PORT = process.env.PORT || 5000;



app.use(cors());

app.use(express.json());



app.use('/api/auth', authRoutes);

app.use('/api/sessions', sessionRoutes);

app.use('/api/user', userRoutes);

app.use('/api/focus', focusRoutes);

app.use('/api/analytics', analyticsRoutes);

app.use('/api/reflections', reflectionRoutes);

app.use('/api/chat', chatRoutes);

app.use('/api/voice', voiceRoutes);

app.use('/api/ai', aiRoutes);

app.use('/api/achievements', achievementRoutes);

app.use('/api/sleep', sleepRoutes);



app.get('/api/health', (_req, res) => {

  res.json({

    status: 'OK',

    message: 'MindMirror AI API is running',

    database: isDbConnected ? 'connected' : 'disconnected',

  });

});



const startServer = async (): Promise<void> => {

  await connectDB();



  app.listen(PORT, () => {

    console.log(`Server running on port ${PORT}`);

    console.log(`API: http://localhost:${PORT}/api`);

  });

};



startServer().catch((error: unknown) => {

  const message = error instanceof Error ? error.message : 'Server startup failed';

  console.error(message);

  process.exit(1);

});



export default app;

