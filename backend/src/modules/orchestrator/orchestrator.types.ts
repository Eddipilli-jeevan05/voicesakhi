/**
 * VoiceSakhi Orchestrator Domain Types
 * Strict typing for intent categories, entities, actions, and execution contracts.
 */

export enum IntentType {
  // 1. CREATE
  CREATE_VISIT = 'CREATE_VISIT',
  CREATE_FOLLOW_UP = 'CREATE_FOLLOW_UP',
  CREATE_HOUSEHOLD = 'CREATE_HOUSEHOLD',
  REGISTER_BENEFICIARY = 'REGISTER_BENEFICIARY',

  // 2. RETRIEVE
  SEARCH_HOUSEHOLDS = 'SEARCH_HOUSEHOLDS',
  RETRIEVE_HOUSEHOLD = 'RETRIEVE_HOUSEHOLD',
  RETRIEVE_BENEFICIARY = 'RETRIEVE_BENEFICIARY',
  RETRIEVE_VISIT_HISTORY = 'RETRIEVE_VISIT_HISTORY',
  RETRIEVE_FOLLOW_UPS = 'RETRIEVE_FOLLOW_UPS',
  RETRIEVE_PENDING_FOLLOW_UPS = 'RETRIEVE_PENDING_FOLLOW_UPS',
  RETRIEVE_WORKER_SUMMARY = 'RETRIEVE_WORKER_SUMMARY',

  // 3. UPDATE
  UPDATE_HOUSEHOLD = 'UPDATE_HOUSEHOLD',
  UPDATE_FOLLOW_UP = 'UPDATE_FOLLOW_UP',
  UPDATE_BENEFICIARY = 'UPDATE_BENEFICIARY',
  UPDATE_VISIT = 'UPDATE_VISIT',

  // 4. COMPLETE
  COMPLETE_FOLLOW_UP = 'COMPLETE_FOLLOW_UP',

  // 5. CLARIFY
  CLARIFY = 'CLARIFY',

  // 6. GENERAL_RESPONSE
  GENERAL_RESPONSE = 'GENERAL_RESPONSE',

  // 7. UNSUPPORTED
  UNSUPPORTED = 'UNSUPPORTED',
}

export enum EntityType {
  VISIT = 'visit',
  FOLLOW_UP = 'follow_up',
  HOUSEHOLD = 'household',
  BENEFICIARY = 'beneficiary',
  WORKER_SUMMARY = 'worker_summary',
  CLARIFICATION = 'clarification',
  GENERAL = 'general',
  UNSUPPORTED = 'unsupported',
}

export enum ActionType {
  CREATE = 'create',
  RETRIEVE = 'retrieve',
  SEARCH = 'search',
  UPDATE = 'update',
  COMPLETE = 'complete',
  CLARIFY = 'clarify',
  INFORM = 'inform',
  REJECT = 'reject',
}

export enum ExecutionStatus {
  SUCCESS = 'success',
  CLARIFICATION_NEEDED = 'clarification_needed',
  CONFIRMATION_REQUIRED = 'confirmation_required',
  UNSUPPORTED = 'unsupported',
  ERROR = 'error',
}

export interface ExtractedParameters {
  householdCode?: string;
  householdId?: string;
  householdAddress?: string;
  householdCandidates?: string[];
  landmark?: string;
  landmarks?: string[];
  beneficiaryName?: string;
  beneficiaryId?: string | null;
  beneficiaryIds?: string[];
  visitDate?: string;
  summary?: string;
  notes?: string | null;
  language?: string;
  title?: string;
  description?: string | null;
  dueDate?: string | null;
  followUpDate?: string | null;
  followUpTitle?: string;
  followUpDescription?: string | null;
  followUpDraft?: {
    title: string;
    dueDate?: string;
    description?: string | null;
    beneficiaryId?: string | null;
  };
  currentAddress?: string;
  newAddress?: string;
  status?: string;
  completedAt?: string | null;
  address?: string;
  fullName?: string;
  dateOfBirth?: string;
  gender?: string;
  searchQuery?: string;
  rawText?: string;
  [key: string]: unknown;
}

export interface StructuredIntent {
  intent: IntentType;
  entity: EntityType;
  action: ActionType;
  extractedParameters: ExtractedParameters;
  confidence: number;
  missingFields: string[];
  requiresConfirmation: boolean;
  clarificationQuestion: string | null;
}

import { ActiveConversationContext } from './conversation/conversation.types';

export interface WorkerExecutionContext {
  id: string;
  villageId: string;
  villageName?: string;
  fullName?: string;
  conversationContext?: ActiveConversationContext;
}

export interface IIntentClassifier {
  classify(input: {
    text: string;
    language?: string;
    workerContext?: WorkerExecutionContext;
    conversationContext?: ActiveConversationContext;
  }): Promise<StructuredIntent>;
}

export interface ActionPlan {
  intent: IntentType;
  entity: EntityType;
  action: ActionType;
  requiresConfirmation: boolean;
  confirmed: boolean;
  missingFields?: string[];
  targetService: string;
}

export interface OrchestratorResponse<T = unknown> {
  status: ExecutionStatus;
  operationStatus: ExecutionStatus;
  intent: IntentType;
  message: string;
  displayText: string;
  spokenText?: string;
  data: T | null;
  structuredResult: T | null;
  requiresConfirmation: boolean;
  operationId?: string;
  actionPlan?: ActionPlan;
  clarificationQuestion?: string | null;
  conversationId?: string;
}
