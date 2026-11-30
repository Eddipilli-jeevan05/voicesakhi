import { z } from 'zod';

export const listHouseholdsQuerySchema = z.object({
  search: z
    .string()
    .trim()
    .max(100, 'Search query must not exceed 100 characters.')
    .optional()
    .transform((val) => (val && val.length > 0 ? val : undefined)),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const householdIdParamSchema = z.object({
  id: z.string().uuid('Invalid household ID format. Expected UUID.'),
});

export const createHouseholdSchema = z
  .object({
    householdCode: z
      .string()
      .trim()
      .max(50, 'Household code must not exceed 50 characters.')
      .optional()
      .transform((val) => (val && val.length > 0 ? val : null)),
    address: z
      .string()
      .trim()
      .max(1000, 'Address must not exceed 1000 characters.')
      .optional()
      .transform((val) => (val && val.length > 0 ? val : null)),
  })
  .refine(
    (data) => data.householdCode !== null || data.address !== null,
    {
      message: 'At least one of household code or address must be provided.',
    }
  );

export const createBeneficiarySchema = z.object({
  fullName: z
    .string({ required_error: 'Beneficiary full name is required.' })
    .trim()
    .min(1, 'Beneficiary full name cannot be empty.')
    .max(255, 'Full name must not exceed 255 characters.'),
  dateOfBirth: z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((val) => (val && val.length > 0 ? val : null))
    .refine(
      (val) => {
        if (!val) return true;
        const d = new Date(val);
        return !isNaN(d.getTime()) && d <= new Date();
      },
      { message: 'Date of birth must be a valid date and cannot be in the future.' }
    )
    .transform((val) => (val ? new Date(val) : null)),
  gender: z
    .string()
    .trim()
    .max(20, 'Gender must not exceed 20 characters.')
    .optional()
    .nullable()
    .transform((val) => (val && val.length > 0 ? val : null)),
});

export const updateHouseholdSchema = z
  .object({
    householdCode: z
      .string()
      .trim()
      .max(50, 'Household code must not exceed 50 characters.')
      .optional()
      .transform((val) => (val !== undefined ? (val && val.length > 0 ? val : null) : undefined)),
    address: z
      .string()
      .trim()
      .max(1000, 'Address must not exceed 1000 characters.')
      .optional()
      .transform((val) => (val !== undefined ? (val && val.length > 0 ? val : null) : undefined)),
  })
  .refine(
    (data) => data.householdCode !== undefined || data.address !== undefined,
    {
      message: 'At least one field (householdCode or address) must be provided for update.',
    }
  );

export type ListHouseholdsQuery = z.infer<typeof listHouseholdsQuerySchema>;
export type CreateHouseholdInput = z.infer<typeof createHouseholdSchema>;
export type UpdateHouseholdInput = z.infer<typeof updateHouseholdSchema>;
export type CreateBeneficiaryInput = z.infer<typeof createBeneficiarySchema>;
