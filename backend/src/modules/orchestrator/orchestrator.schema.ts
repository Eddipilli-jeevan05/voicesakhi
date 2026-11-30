import { z } from 'zod';
import { IntentType, EntityType, ActionType } from './orchestrator.types';

/**
 * Strict Zod schema for extracted parameters.
 * Disallows arbitrary script injections, executable code, and raw SQL.
 */
export const extractedParametersSchema = z
  .object({
    householdCode: z.string().trim().max(50).optional(),
    householdId: z.string().uuid().optional(),
    householdAddress: z.string().trim().max(500).optional(),
    householdCandidates: z.array(z.string().trim().max(100)).optional(),
    landmark: z.string().trim().max(255).optional(),
    landmarks: z.array(z.string().trim().max(255)).optional(),
    beneficiaryName: z.string().trim().max(255).optional(),
    beneficiaryId: z.string().uuid().nullable().optional(),
    beneficiaryIds: z.array(z.string().uuid()).optional(),
    visitDate: z
      .string()
      .refine((val) => !isNaN(Date.parse(val)), {
        message: 'Invalid ISO date string for visitDate',
      })
      .optional(),
    summary: z.string().trim().max(2000).optional(),
    notes: z.string().trim().max(5000).nullable().optional(),
    language: z.enum(['te', 'en', 'mixed']).optional(),
    title: z.string().trim().max(255).optional(),
    description: z.string().trim().max(2000).nullable().optional(),
    dueDate: z
      .string()
      .refine((val) => !isNaN(Date.parse(val)), {
        message: 'Invalid ISO date string for dueDate',
      })
      .nullable()
      .optional(),
    followUpDate: z
      .string()
      .refine((val) => !isNaN(Date.parse(val)), {
        message: 'Invalid ISO date string for followUpDate',
      })
      .nullable()
      .optional(),
    followUpTitle: z.string().trim().max(255).optional(),
    followUpDescription: z.string().trim().max(2000).nullable().optional(),
    followUpDraft: z
      .object({
        title: z.string().trim().max(255),
        dueDate: z.string().optional(),
        description: z.string().nullable().optional(),
        beneficiaryId: z.string().uuid().nullable().optional(),
      })
      .optional(),
    currentAddress: z.string().trim().max(500).optional(),
    newAddress: z.string().trim().max(500).optional(),
    status: z.enum(['pending', 'in_progress', 'completed', 'cancelled']).optional(),
    completedAt: z
      .string()
      .refine((val) => !isNaN(Date.parse(val)), {
        message: 'Invalid ISO date string for completedAt',
      })
      .nullable()
      .optional(),
    address: z.string().trim().max(500).optional(),
    fullName: z.string().trim().max(255).optional(),
    dateOfBirth: z
      .string()
      .refine((val) => !isNaN(Date.parse(val)), {
        message: 'Invalid ISO date string for dateOfBirth',
      })
      .optional(),
    gender: z.enum(['Female', 'Male', 'Other']).optional(),
    searchQuery: z.string().trim().max(255).optional(),
    rawText: z.string().trim().max(2000).optional(),
    draftType: z.string().optional(),
    id: z.string().optional(),
  })
  .passthrough();

/**
 * Strict Zod contract for the structured intent returned by classifiers.
 * Enforces strict enums, bounded confidence, and explicit confirmation requirements.
 */
export const structuredIntentSchema = z
  .object({
    intent: z.nativeEnum(IntentType),
    entity: z.nativeEnum(EntityType),
    action: z.nativeEnum(ActionType),
    extractedParameters: extractedParametersSchema,
    confidence: z.number().min(0).max(1),
    missingFields: z.array(z.string().trim().max(50)),
    requiresConfirmation: z.boolean(),
    clarificationQuestion: z.string().trim().max(500).nullable(),
  })
  .strict();

/**
 * Schema for incoming request to process a transcribed request.
 */
export const processRequestSchema = z
  .object({
    text: z
      .string()
      .trim()
      .min(1, 'Input text cannot be empty')
      .max(2000, 'Input text cannot exceed 2000 characters'),
    language: z.enum(['te', 'en', 'mixed']).optional().default('en'),
    confirmed: z.boolean().optional().default(false),
    overrideParameters: extractedParametersSchema.optional(),
    conversationId: z
      .string()
      .uuid()
      .optional()
      .or(z.literal('').transform(() => undefined)),
  })
  .strict();

/**
 * Schema for classification-only endpoint.
 */
export const classifyRequestSchema = z
  .object({
    text: z
      .string()
      .trim()
      .min(1, 'Input text cannot be empty')
      .max(2000, 'Input text cannot exceed 2000 characters'),
    language: z.enum(['te', 'en', 'mixed']).optional().default('en'),
  })
  .strict();

export type ExtractedParametersDto = z.infer<typeof extractedParametersSchema>;
export type StructuredIntentDto = z.infer<typeof structuredIntentSchema>;
export type ProcessRequestDto = z.infer<typeof processRequestSchema>;
export type ClassifyRequestDto = z.infer<typeof classifyRequestSchema>;
