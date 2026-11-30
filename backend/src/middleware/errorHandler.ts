import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { Prisma } from '@prisma/client';

export interface AppError extends Error {
  statusCode?: number;
  details?: unknown;
}

export const errorHandler = (
  err: Error | AppError,
  req: Request,
  res: Response,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  next: NextFunction
): void => {
  // Handle Zod Validation Errors
  if (err instanceof ZodError) {
    res.status(400).json({
      status: 'error',
      message: 'Validation failed',
      errors: err.errors.map((e) => ({
        path: e.path.join('.'),
        message: e.message,
      })),
    });
    return;
  }

  // Handle Prisma Database Known Request Errors
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      res.status(409).json({
        status: 'error',
        message: 'A unique constraint violation occurred.',
      });
      return;
    }
    if (err.code === 'P2003') {
      res.status(400).json({
        status: 'error',
        message: 'A foreign key constraint violation occurred.',
      });
      return;
    }
    if (err.code === 'P2025') {
      res.status(404).json({
        status: 'error',
        message: 'The requested resource was not found.',
      });
      return;
    }
  }

  const customErr = err as AppError;
  const statusCode = customErr.statusCode || 500;
  const message = customErr.message || 'Internal Server Error';

  if (process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'test') {
    if (statusCode === 500) {
      console.error(`[Error] ${req.method} ${req.path}:`, err);
    }
  }

  res.status(statusCode).json({
    status: 'error',
    message,
    ...(process.env.NODE_ENV === 'development' && customErr.details ? { details: customErr.details } : {}),
  });
};
