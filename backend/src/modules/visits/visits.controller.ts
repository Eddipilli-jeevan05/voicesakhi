import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../config/db';
import {
  listVisitsQuerySchema,
  visitIdParamSchema,
  createVisitBodySchema,
} from './visits.schema';

/**
 * GET /api/v1/visits
 * List visits conducted by the authenticated worker.
 */
export const listVisits = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const worker = req.worker!;
    const query = listVisitsQuerySchema.parse(req.query);

    const whereClause: Record<string, unknown> = {
      workerId: worker.id,
    };

    if (query.householdId) {
      whereClause.householdId = query.householdId;
    }

    if (query.startDate || query.endDate) {
      whereClause.visitDate = {
        ...(query.startDate ? { gte: new Date(query.startDate) } : {}),
        ...(query.endDate ? { lte: new Date(query.endDate) } : {}),
      };
    }

    const skip = (query.page - 1) * query.limit;

    const [visits, total] = await Promise.all([
      prisma.visit.findMany({
        where: whereClause,
        include: {
          household: {
            select: {
              id: true,
              householdCode: true,
              address: true,
            },
          },
          visitBeneficiaries: {
            include: {
              beneficiary: {
                select: {
                  id: true,
                  fullName: true,
                  dateOfBirth: true,
                  gender: true,
                },
              },
            },
          },
        },
        orderBy: { visitDate: 'desc' },
        skip,
        take: query.limit,
      }),
      prisma.visit.count({ where: whereClause }),
    ]);

    // Format output to flatten visitBeneficiaries
    const formattedVisits = visits.map((v) => ({
      id: v.id,
      workerId: v.workerId,
      householdId: v.householdId,
      household: v.household,
      visitDate: v.visitDate,
      language: v.language,
      summary: v.summary,
      notes: v.notes,
      createdAt: v.createdAt,
      updatedAt: v.updatedAt,
      beneficiaries: v.visitBeneficiaries.map((vb) => vb.beneficiary),
    }));

    res.status(200).json({
      status: 'success',
      data: {
        visits: formattedVisits,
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
 * POST /api/v1/visits
 * Create a confirmed field visit with atomic beneficiary associations.
 */
export const createVisit = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const worker = req.worker!;
    const body = createVisitBodySchema.parse(req.body);

    // 1. Validate that the household belongs to the worker's assigned village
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

    // 2. Check for rapid duplicate submission (within 10 seconds with same worker, household, and summary)
    const recentDuplicate = await prisma.visit.findFirst({
      where: {
        workerId: worker.id,
        householdId: body.householdId,
        summary: body.summary,
        createdAt: {
          gte: new Date(Date.now() - 10000),
        },
      },
    });

    if (recentDuplicate) {
      res.status(409).json({
        status: 'error',
        message: 'Duplicate visit submission detected. A visit for this household with identical summary was already recorded.',
      });
      return;
    }

    // 3. Validate that all selected beneficiaries belong to this exact household
    if (body.beneficiaryIds.length > 0) {
      const validBeneficiaries = await prisma.beneficiary.findMany({
        where: {
          id: { in: body.beneficiaryIds },
          householdId: body.householdId,
        },
        select: { id: true },
      });

      if (validBeneficiaries.length !== body.beneficiaryIds.length) {
        res.status(400).json({
          status: 'error',
          message: 'One or more selected beneficiaries do not belong to the specified household.',
        });
        return;
      }
    }

    // 4. Atomically persist visit and its beneficiary associations in a transaction
    const newVisit = await prisma.$transaction(
      async (tx) => {
      const visit = await tx.visit.create({
        data: {
          workerId: worker.id,
          householdId: body.householdId,
          visitDate: body.visitDate,
          language: body.language,
          summary: body.summary,
          notes: body.notes || null,
        },
      });

      if (body.beneficiaryIds.length > 0) {
        await tx.visitBeneficiary.createMany({
          data: body.beneficiaryIds.map((bId) => ({
            visitId: visit.id,
            beneficiaryId: bId,
          })),
        });
      }

      return tx.visit.findUnique({
        where: { id: visit.id },
        include: {
          household: {
            select: {
              id: true,
              householdCode: true,
              address: true,
            },
          },
          visitBeneficiaries: {
            include: {
              beneficiary: {
                select: {
                  id: true,
                  fullName: true,
                  dateOfBirth: true,
                  gender: true,
                },
              },
            },
          },
        },
      });
    }, { maxWait: 15000, timeout: 20000 });

    if (!newVisit) {
      throw new Error('Failed to retrieve newly created visit.');
    }

    res.status(201).json({
      status: 'success',
      data: {
        id: newVisit.id,
        workerId: newVisit.workerId,
        householdId: newVisit.householdId,
        household: newVisit.household,
        visitDate: newVisit.visitDate,
        language: newVisit.language,
        summary: newVisit.summary,
        notes: newVisit.notes,
        createdAt: newVisit.createdAt,
        updatedAt: newVisit.updatedAt,
        beneficiaries: newVisit.visitBeneficiaries.map((vb) => vb.beneficiary),
      },
    });
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/v1/visits/:id
 * Retrieve a specific confirmed visit by ID, scoped to the authenticated worker.
 */
export const getVisitById = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const worker = req.worker!;
    const { id } = visitIdParamSchema.parse(req.params);

    const visit = await prisma.visit.findFirst({
      where: {
        id,
        workerId: worker.id,
      },
      include: {
        household: {
          select: {
            id: true,
            householdCode: true,
            address: true,
          },
        },
        visitBeneficiaries: {
          include: {
            beneficiary: {
              select: {
                id: true,
                fullName: true,
                dateOfBirth: true,
                gender: true,
              },
            },
          },
        },
      },
    });

    if (!visit) {
      res.status(404).json({
        status: 'error',
        message: 'Visit not found or does not belong to your account.',
      });
      return;
    }

    res.status(200).json({
      status: 'success',
      data: {
        id: visit.id,
        workerId: visit.workerId,
        householdId: visit.householdId,
        household: visit.household,
        visitDate: visit.visitDate,
        language: visit.language,
        summary: visit.summary,
        notes: visit.notes,
        createdAt: visit.createdAt,
        updatedAt: visit.updatedAt,
        beneficiaries: visit.visitBeneficiaries.map((vb) => vb.beneficiary),
      },
    });
  } catch (err) {
    next(err);
  }
};
