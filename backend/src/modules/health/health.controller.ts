import { Request, Response } from 'express';

export const getHealth = (req: Request, res: Response): void => {
  res.status(200).json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    service: 'voicesakhi-backend',
    version: '0.1.0',
    environment: process.env.NODE_ENV || 'development',
  });
};
