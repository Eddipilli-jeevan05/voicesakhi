import { z } from 'zod';
import { FollowUpStatus } from '@prisma/client';

export const listFollowUpsQuerySchema = z.object({
  status: z.nativeEnum(FollowUpStatus).optional(),
  householdId: z.string().uuid('Invalid household ID format').optional(),
  dueDate: z.string().date('Invalid due date format (YYYY-MM-DD expected)').optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const createFollowUpBodySchema = z.object({
  householdId: z.string().uuid('Invalid household ID format'),
  beneficiaryId: z.string().uuid('Invalid beneficiary ID format').optional(),
  sourceVisitId: z.string().uuid('Invalid source visit ID format').optional(),
  title: z.string().trim().min(1, 'Title is required'),
  description: z.string().trim().optional(),
  dueDate: z.coerce.date().optional(),
  status: z.nativeEnum(FollowUpStatus).optional().default(FollowUpStatus.pending),
});

export const updateFollowUpBodySchema = z.object({
  status: z.nativeEnum(FollowUpStatus).optional(),
  title: z.string().trim().min(1).optional(),
  description: z.string().trim().optional(),
  dueDate: z.coerce.date().nullable().optional(),
});

export const followUpIdParamSchema = z.object({
  id: z.string().uuid('Invalid follow-up ID format'),
});

export type ListFollowUpsQuery = z.infer<typeof listFollowUpsQuerySchema>;
export type CreateFollowUpBody = z.infer<typeof createFollowUpBodySchema>;
export type UpdateFollowUpBody = z.infer<typeof updateFollowUpBodySchema>;
