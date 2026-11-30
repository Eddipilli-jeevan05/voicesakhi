import { z } from 'zod';
import { IntentType, EntityType, ActionType } from '../orchestrator.types';

export const structuredLlmExtractionSchema = z.object({
  intent: z.nativeEnum(IntentType),
  entity: z.nativeEnum(EntityType),
  action: z.nativeEnum(ActionType),
  householdIdentifier: z.string().nullable().optional(),
  beneficiaryName: z.string().nullable().optional(),
  landmark: z.string().nullable().optional(),
  visitDate: z.string().nullable().optional(),
  followUpDate: z.string().nullable().optional(),
  visitSummary: z.string().nullable().optional(),
  confidence: z.number().min(0).max(1),
  missingFields: z.array(z.string()).default([]),
  clarificationRequired: z.boolean().default(false),
  clarificationQuestion: z.string().nullable().optional(),
});

export type StructuredLlmExtraction = z.infer<typeof structuredLlmExtractionSchema>;

export interface BudgetUsageState {
  currentSpentINR: number;
  maxBudgetINR: number;
  totalCalls: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  killSwitchTriggered: boolean;
}
