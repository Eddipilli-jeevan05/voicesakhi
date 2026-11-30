import { z } from 'zod';

export const listVisitsQuerySchema = z.object({
  householdId: z.string().uuid('Invalid household ID format').optional(),
  startDate: z.string().datetime({ message: 'Invalid startDate format (ISO expected)' }).optional(),
  endDate: z.string().datetime({ message: 'Invalid endDate format (ISO expected)' }).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const visitIdParamSchema = z.object({
  id: z.string().uuid('Invalid visit ID format. Expected UUID.'),
});

export const createVisitBodySchema = z.object({
  householdId: z.string().uuid('Invalid household ID format'),
  visitDate: z.coerce.date({ message: 'Valid visitDate is required' }).refine(
    (d) => !isNaN(d.getTime()),
    { message: 'Valid visitDate is required' }
  ),
  language: z.enum(['te', 'en', 'te-en'], {
    errorMap: () => ({ message: 'Language must be one of: te, en, te-en' }),
  }),
  summary: z
    .string({ required_error: 'Visit summary is required' })
    .trim()
    .min(3, 'Confirmed summary must be at least 3 characters long')
    .max(5000, 'Summary must not exceed 5000 characters'),
  notes: z
    .string()
    .trim()
    .max(10000, 'Notes must not exceed 10000 characters')
    .optional()
    .nullable()
    .transform((val) => (val && val.length > 0 ? val : null)),
  beneficiaryIds: z
    .array(z.string().uuid('Invalid beneficiary ID format'))
    .optional()
    .default([])
    .transform((ids) => Array.from(new Set(ids))),
});

export type ListVisitsQuery = z.infer<typeof listVisitsQuerySchema>;
export type VisitIdParam = z.infer<typeof visitIdParamSchema>;
export type CreateVisitBody = z.infer<typeof createVisitBodySchema>;
