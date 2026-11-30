import { Request, Response, NextFunction } from 'express';
import { FollowUpStatus } from '@prisma/client';
import { prisma } from '../../config/db';
import {
  listFollowUpsQuerySchema,
  createFollowUpBodySchema,
  updateFollowUpBodySchema,
  followUpIdParamSchema,
} from './follow-ups.schema';

/**
 * GET /api/v1/follow-ups
 * List follow-up tasks belonging to the authenticated worker.
 */
export const listFollowUps = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const worker = req.worker!;
    const query = listFollowUpsQuerySchema.parse(req.query);

    const whereClause: Record<string, unknown> = {
      workerId: worker.id,
    };

    if (query.status) {
      whereClause.status = query.status;
    }

    if (query.householdId) {
      whereClause.householdId = query.householdId;
    }

    if (query.dueDate) {
      whereClause.dueDate = new Date(query.dueDate);
    }

    const skip = (query.page - 1) * query.limit;

    const [followUps, total] = await Promise.all([
      prisma.followUp.findMany({
        where: whereClause,
        include: {
          household: {
            select: {
              id: true,
              householdCode: true,
              address: true,
            },
          },
          beneficiary: {
            select: {
              id: true,
              fullName: true,
              dateOfBirth: true,
              gender: true,
            },
          },
          sourceVisit: {
            select: {
              id: true,
              visitDate: true,
              summary: true,
            },
          },
        },
        orderBy: [
          { status: 'asc' },
          { dueDate: 'asc' },
          { createdAt: 'desc' },
        ],
        skip,
        take: query.limit,
      }),
      prisma.followUp.count({ where: whereClause }),
    ]);

    res.status(200).json({
      status: 'success',
      data: {
        followUps,
        pagination: {
          total,
          page: query.page,
          limit: query.limit,
          totalPages: Math.ceil(total / query.limit),
        },
      },
    });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/v1/follow-ups
 * Create a new follow-up task.
 */
export const createFollowUp = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const worker = req.worker!;
    const body = createFollowUpBodySchema.parse(req.body);

    // 1. Validate household belongs to worker's assigned village
    const household = await prisma.household.findFirst({
      where: {
        id: body.householdId,
        villageId: worker.villageId,
      },
    });

    if (!household) {
      res.status(404).json({
        status: 'error',
        message: 'Household not found or does not belong to your assigned village.',
      });
      return;
    }

    // 2. Validate optional beneficiary belongs to the specified household
    if (body.beneficiaryId) {
      const beneficiary = await prisma.beneficiary.findFirst({
        where: {
          id: body.beneficiaryId,
          householdId: body.householdId,
        },
      });

      if (!beneficiary) {
        res.status(400).json({
          status: 'error',
          message: 'Specified beneficiary does not belong to the target household.',
        });
        return;
      }
    }

    // 3. Validate optional source visit belongs to same household and authenticated worker
    if (body.sourceVisitId) {
      const sourceVisit = await prisma.visit.findFirst({
        where: {
          id: body.sourceVisitId,
          householdId: body.householdId,
          workerId: worker.id,
        },
      });

      if (!sourceVisit) {
        res.status(400).json({
          status: 'error',
          message: 'Source visit does not belong to the target household or authenticated worker.',
        });
        return;
      }
    }

    const followUp = await prisma.followUp.create({
      data: {
        workerId: worker.id,
        householdId: body.householdId,
        beneficiaryId: body.beneficiaryId || null,
        sourceVisitId: body.sourceVisitId || null,
        title: body.title,
        description: body.description || null,
        dueDate: body.dueDate || null,
        status: body.status,
      },
      include: {
        household: {
          select: {
            id: true,
            householdCode: true,
            address: true,
          },
        },
        beneficiary: {
          select: {
            id: true,
            fullName: true,
            dateOfBirth: true,
            gender: true,
          },
        },
      },
    });

    res.status(201).json({
      status: 'success',
      data: followUp,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * PATCH /api/v1/follow-ups/:id
 * Update status, due date, description, or title of an existing follow-up.
 */
export const updateFollowUp = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const worker = req.worker!;
    const { id } = followUpIdParamSchema.parse(req.params);
    const body = updateFollowUpBodySchema.parse(req.body);

    // Verify follow-up belongs to the authenticated worker
    const existingFollowUp = await prisma.followUp.findFirst({
      where: {
        id,
        workerId: worker.id,
      },
    });

    if (!existingFollowUp) {
      res.status(404).json({
        status: 'error',
        message: 'Follow-up not found or unauthorized.',
      });
      return;
    }

    // Determine completion timestamp transitions
    let completedAt = existingFollowUp.completedAt;
    if (body.status !== undefined) {
      if (body.status === FollowUpStatus.completed && existingFollowUp.status !== FollowUpStatus.completed) {
        completedAt = new Date();
      } else if (body.status !== FollowUpStatus.completed && existingFollowUp.status === FollowUpStatus.completed) {
        completedAt = null;
      }
    }

    const updatedFollowUp = await prisma.followUp.update({
      where: { id },
      data: {
        ...(body.title !== undefined ? { title: body.title } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.dueDate !== undefined ? { dueDate: body.dueDate } : {}),
        ...(body.status !== undefined ? { status: body.status, completedAt } : {}),
      },
      include: {
        household: {
          select: {
            id: true,
            householdCode: true,
            address: true,
          },
        },
        beneficiary: {
          select: {
            id: true,
            fullName: true,
            dateOfBirth: true,
            gender: true,
          },
        },
      },
    });

    res.status(200).json({
      status: 'success',
      data: updatedFollowUp,
    });
  } catch (err) {
    next(err);
  }
};
