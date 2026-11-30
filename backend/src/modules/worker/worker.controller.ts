import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../config/db';

/**
 * GET /api/v1/worker/me
 * Retrieve the authenticated worker's profile, assigned village, and PHC.
 */
export const getAuthenticatedWorkerProfile = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const worker = req.worker!;

    const profile = await prisma.worker.findUnique({
      where: { id: worker.id },
      include: {
        village: {
          include: {
            phc: true,
          },
        },
      },
    });

    if (!profile) {
      res.status(404).json({
        status: 'error',
        message: 'Worker profile not found.',
      });
      return;
    }

    res.status(200).json({
      status: 'success',
      data: {
        id: profile.id,
        authUserId: profile.authUserId,
        fullName: profile.fullName,
        phone: profile.phone,
        preferredLanguage: profile.preferredLanguage,
        createdAt: profile.createdAt,
        village: {
          id: profile.village.id,
          name: profile.village.name,
          phc: {
            id: profile.village.phc.id,
            name: profile.village.phc.name,
            code: profile.village.phc.code,
          },
        },
      },
    });
  } catch (err) {
    next(err);
  }
};
