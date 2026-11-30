import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../config/db';
import {
  listHouseholdsQuerySchema,
  householdIdParamSchema,
  createHouseholdSchema,
  updateHouseholdSchema,
  createBeneficiarySchema,
} from './households.schema';

/**
 * GET /api/v1/households
 * List households in the authenticated worker's assigned village.
 */
export const listHouseholds = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const worker = req.worker!;
    const query = listHouseholdsQuerySchema.parse(req.query);

    const whereClause: Record<string, unknown> = {
      villageId: worker.villageId,
    };

    if (query.search) {
      whereClause.OR = [
        { householdCode: { contains: query.search, mode: 'insensitive' } },
        { address: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const skip = (query.page - 1) * query.limit;

    const [households, total] = await Promise.all([
      prisma.household.findMany({
        where: whereClause,
        include: {
          beneficiaries: {
            select: {
              id: true,
              fullName: true,
              dateOfBirth: true,
              gender: true,
            },
          },
          _count: {
            select: { beneficiaries: true },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.limit,
      }),
      prisma.household.count({ where: whereClause }),
    ]);

    res.status(200).json({
      status: 'success',
      data: {
        households,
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
 * POST /api/v1/households
 * Create a new household strictly scoped to the authenticated worker's assigned village.
 */
export const createHousehold = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const worker = req.worker!;
    const validatedData = createHouseholdSchema.parse(req.body);

    // Duplicate householdCode check in the worker's village (case-insensitive)
    if (validatedData.householdCode) {
      const existing = await prisma.household.findFirst({
        where: {
          villageId: worker.villageId,
          householdCode: {
            equals: validatedData.householdCode,
            mode: 'insensitive',
          },
        },
        select: { id: true, householdCode: true },
      });

      if (existing) {
        res.status(409).json({
          status: 'error',
          message: `Household with code "${validatedData.householdCode}" already exists in your assigned village.`,
        });
        return;
      }
    }

    // Persist household to Supabase PostgreSQL scoped to worker.villageId
    const household = await prisma.household.create({
      data: {
        villageId: worker.villageId,
        householdCode: validatedData.householdCode,
        address: validatedData.address,
      },
      include: {
        beneficiaries: {
          select: {
            id: true,
            fullName: true,
            dateOfBirth: true,
            gender: true,
          },
        },
        _count: {
          select: { beneficiaries: true },
        },
      },
    });

    res.status(201).json({
      status: 'success',
      data: {
        household,
      },
    });
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/v1/households/:id
 * Retrieve a specific household and its beneficiaries (scoped to worker's village).
 */
export const getHouseholdById = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const worker = req.worker!;
    const { id } = householdIdParamSchema.parse(req.params);

    const household = await prisma.household.findFirst({
      where: {
        id,
        villageId: worker.villageId,
      },
      include: {
        beneficiaries: {
          select: {
            id: true,
            fullName: true,
            dateOfBirth: true,
            gender: true,
            createdAt: true,
          },
        },
        _count: {
          select: {
            beneficiaries: true,
            visits: true,
            followUps: true,
          },
        },
      },
    });

    if (!household) {
      res.status(404).json({
        status: 'error',
        message: 'Household not found or does not belong to your assigned village.',
      });
      return;
    }

    res.status(200).json({
      status: 'success',
      data: household,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/v1/households/:id/beneficiaries
 * Retrieve beneficiaries belonging to a specific household.
 */
export const getHouseholdBeneficiaries = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const worker = req.worker!;
    const { id } = householdIdParamSchema.parse(req.params);

    // Verify household exists and belongs to the worker's village
    const household = await prisma.household.findFirst({
      where: {
        id,
        villageId: worker.villageId,
      },
      select: { id: true },
    });

    if (!household) {
      res.status(404).json({
        status: 'error',
        message: 'Household not found or does not belong to your assigned village.',
      });
      return;
    }

    const beneficiaries = await prisma.beneficiary.findMany({
      where: { householdId: id },
      select: {
        id: true,
        householdId: true,
        fullName: true,
        dateOfBirth: true,
        gender: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: { fullName: 'asc' },
    });

    res.status(200).json({
      status: 'success',
      data: beneficiaries,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/v1/households/:id/beneficiaries
 * Register a new beneficiary in a household scoped to the authenticated worker's village.
 */
export const createBeneficiary = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const worker = req.worker!;
    const { id: householdId } = householdIdParamSchema.parse(req.params);
    const validatedData = createBeneficiarySchema.parse(req.body);

    // Verify household exists and belongs to the authenticated worker's assigned village
    const household = await prisma.household.findFirst({
      where: {
        id: householdId,
        villageId: worker.villageId,
      },
      select: { id: true, villageId: true, householdCode: true },
    });

    if (!household) {
      res.status(404).json({
        status: 'error',
        message: 'Household not found or does not belong to your assigned village.',
      });
      return;
    }

    // Persist beneficiary in Supabase PostgreSQL
    const beneficiary = await prisma.beneficiary.create({
      data: {
        householdId,
        fullName: validatedData.fullName,
        dateOfBirth: validatedData.dateOfBirth,
        gender: validatedData.gender,
      },
      select: {
        id: true,
        householdId: true,
        fullName: true,
        dateOfBirth: true,
        gender: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    res.status(201).json({
      status: 'success',
      data: {
        beneficiary,
      },
    });
  } catch (err) {
    next(err);
  }
};

/**
 * PATCH /api/v1/households/:id
 * Partially update a household's code and/or address.
 * Strictly scoped to the authenticated worker's assigned village.
 */
export const updateHousehold = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const worker = req.worker!;
    const { id } = householdIdParamSchema.parse(req.params);
    const validatedData = updateHouseholdSchema.parse(req.body);

    // 1. Verify household exists and belongs to the authenticated worker's village
    const existing = await prisma.household.findFirst({
      where: {
        id,
        villageId: worker.villageId,
      },
      select: {
        id: true,
        villageId: true,
        householdCode: true,
        address: true,
      },
    });

    if (!existing) {
      res.status(404).json({
        status: 'error',
        message: 'Household not found or does not belong to your assigned village.',
      });
      return;
    }

    // 2. Duplicate householdCode check if householdCode is being updated to a new non-null value
    if (
      validatedData.householdCode !== undefined &&
      validatedData.householdCode !== null &&
      validatedData.householdCode.toLowerCase() !== existing.householdCode?.toLowerCase()
    ) {
      const duplicate = await prisma.household.findFirst({
        where: {
          villageId: worker.villageId,
          householdCode: {
            equals: validatedData.householdCode,
            mode: 'insensitive',
          },
          id: {
            not: id,
          },
        },
        select: { id: true },
      });

      if (duplicate) {
        res.status(409).json({
          status: 'error',
          message: `Household with code "${validatedData.householdCode}" already exists in your assigned village.`,
        });
        return;
      }
    }

    // 3. Prepare strictly permitted update fields (never allow changing villageId or worker context)
    const updatePayload: { householdCode?: string | null; address?: string | null } = {};
    if (validatedData.householdCode !== undefined) {
      updatePayload.householdCode = validatedData.householdCode;
    }
    if (validatedData.address !== undefined) {
      updatePayload.address = validatedData.address;
    }

    // 4. Persist update in Supabase PostgreSQL, preserving existing beneficiaries and counts
    const updatedHousehold = await prisma.household.update({
      where: { id },
      data: updatePayload,
      include: {
        beneficiaries: {
          select: {
            id: true,
            fullName: true,
            dateOfBirth: true,
            gender: true,
            createdAt: true,
          },
        },
        _count: {
          select: {
            beneficiaries: true,
            visits: true,
            followUps: true,
          },
        },
      },
    });

    res.status(200).json({
      status: 'success',
      data: {
        household: updatedHousehold,
      },
    });
  } catch (err) {
    next(err);
  }
};
