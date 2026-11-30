import express, { Express, Request, Response } from 'express';
import cors from 'cors';
import { env } from './config/env';
import healthRoutes from './modules/health/health.routes';
import householdRoutes from './modules/households/households.routes';
import visitRoutes from './modules/visits/visits.routes';
import followUpRoutes from './modules/follow-ups/follow-ups.routes';
import workerRoutes from './modules/worker/worker.routes';
import orchestratorRoutes from './modules/orchestrator/orchestrator.routes';
import speechRoutes from './modules/speech/speech.routes';
import { errorHandler } from './middleware/errorHandler';

export const createApp = (): Express => {
  const app = express();

  const configuredOrigins = env.CORS_ORIGIN
    ? env.CORS_ORIGIN.split(',').map((o) => o.trim()).filter(Boolean)
    : [];

  const allowedOrigins = [
    ...configuredOrigins,
    'http://localhost:3000',
    'http://127.0.0.1:3000',
  ];

  app.use(
    cors({
      origin: (requestOrigin, callback) => {
        // Allow requests with no origin (like mobile apps, curl, or test runners)
        if (!requestOrigin) return callback(null, true);
        if (
          configuredOrigins.includes('*') ||
          allowedOrigins.includes(requestOrigin) ||
          /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(requestOrigin) ||
          /^https:\/\/.*\.vercel\.app$/.test(requestOrigin)
        ) {
          return callback(null, true);
        }
        return callback(null, false);
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    })
  );

  app.use(express.json());

  // Mount API v1 module routes
  app.use('/api/v1', healthRoutes);
  app.use('/api/v1/worker', workerRoutes);
  app.use('/api/v1/households', householdRoutes);
  app.use('/api/v1/visits', visitRoutes);
  app.use('/api/v1/follow-ups', followUpRoutes);
  app.use('/api/v1/orchestrator', orchestratorRoutes);
  app.use('/api/v1/speech', speechRoutes);

  // 404 Handler
  app.use((req: Request, res: Response) => {
    res.status(404).json({
      status: 'error',
      message: `Route not found: ${req.method} ${req.path}`,
    });
  });

  // Global Error Handler
  app.use(errorHandler);

  return app;
};
