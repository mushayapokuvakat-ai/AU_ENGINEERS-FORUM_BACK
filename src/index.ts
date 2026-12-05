import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';
import { createServer } from 'http';
import { Server } from 'socket.io';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;
const httpServer = createServer(app);

// Build normalized allowed origins list (strips trailing slashes so https://au-engineers-forum.vercel.app/ works cleanly)
const normalizeOrigin = (url: string) => url.trim().replace(/\/+$/, '');
const allowedOrigins = Array.from(
  new Set(
    [
      'https://au-engineers-forum.vercel.app',
      'http://localhost:3000',
      ...(process.env.CLIENT_URL ? process.env.CLIENT_URL.split(',') : []),
    ]
      .map(normalizeOrigin)
      .filter(Boolean)
  )
);

const corsOriginCheck = (
  origin: string | undefined,
  callback: (err: Error | null, allow?: boolean) => void
) => {
  // Allow non-browser / healthcheck requests with no Origin header, or whitelisted origins
  if (!origin || allowedOrigins.includes(normalizeOrigin(origin))) {
    callback(null, true);
  } else {
    callback(new Error(`Origin ${origin} not allowed by CORS`));
  }
};

import { setupSockets } from './sockets';

// Setup Socket.IO with matching CORS rules
const io = new Server(httpServer, {
  cors: {
    origin: corsOriginCheck,
    methods: ['GET', 'POST'],
    credentials: true,
  },
});
setupSockets(io);

import authRoutes from './routes/authRoutes';
import projectRoutes from './routes/projectRoutes';
import profileRoutes from './routes/profileRoutes';
import postRoutes from './routes/postRoutes';
import adminRoutes from './routes/adminRoutes';
import messageRoutes from './routes/messageRoutes';

// Middleware
app.use(helmet());
app.use(
  cors({
    origin: corsOriginCheck,
    credentials: true,
  })
);
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/projects', projectRoutes);
app.use('/api/profiles', profileRoutes);
app.use('/api/posts', postRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/messages', messageRoutes);

import prisma from './config/db';

// Health / root route
app.get('/', (req, res) => {
  res.status(200).json({ message: 'AU Engineers Platform API is running' });
});

// Warm-up health endpoint that wakes both Render and Neon PostgreSQL compute
app.get('/api/health', async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.status(200).json({ status: 'ok', db: 'connected' });
  } catch (err: any) {
    res.status(503).json({ status: 'warming', error: err.message });
  }
});

// Start server
httpServer.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});
