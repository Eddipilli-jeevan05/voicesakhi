import { AuthenticatedWorker } from '../../types/express';
import {
  IIntentClassifier,
  StructuredIntent,
  OrchestratorResponse,
  ExtractedParameters,
} from './orchestrator.types';
import { structuredIntentSchema } from './orchestrator.schema';
import { getIntentClassifier } from './intentClassifier';
import { DomainDispatcher } from './domainDispatcher';
import { ResponseFormatter } from './responseFormatter';
import { ConversationService } from './conversation/conversation.service';
import { ActiveConversationContext } from './conversation/conversation.types';

export class OrchestratorService {
  private classifier: IIntentClassifier;

  constructor(classifier?: IIntentClassifier) {
    this.classifier = classifier || getIntentClassifier();
  }

  /**
   * Set or override the intent classifier (useful for tests or switching providers).
   */
  public setClassifier(classifier: IIntentClassifier): void {
    this.classifier = classifier;
  }

  /**
   * Classify transcribed text and return a validated structured intent contract.
   */
  public async classifyIntent(params: {
    text: string;
    language?: string;
    worker: AuthenticatedWorker;
    conversationContext?: ActiveConversationContext;
  }): Promise<StructuredIntent> {
    const rawIntent = await this.classifier.classify({
      text: params.text,
      language: params.language,
      workerContext: {
        id: params.worker.id,
        villageId: params.worker.villageId,
        villageName: params.worker.village?.name,
        fullName: params.worker.fullName,
        conversationContext: params.conversationContext,
      },
      conversationContext: params.conversationContext,
    });

    // Validate with strict Zod schema before returning
    return structuredIntentSchema.parse(rawIntent);
  }

  /**
   * Full end-to-end conversational processing:
   * 1. Conversation Context Loading
   * 2. Transcribed text -> Intent Classification with Context
   * 3. Strict Zod Schema Validation
   * 4. Domain Dispatch with Context Resolution
   * 5. Voice-ready Response Formatting
   * 6. Turn Recording & Conversation State Update
   */
  public async processRequest(params: {
    text: string;
    language?: string;
    confirmed?: boolean;
    overrideParameters?: ExtractedParameters;
    conversationId?: string;
    worker: AuthenticatedWorker;
  }): Promise<OrchestratorResponse> {
    const { text, language, confirmed = false, overrideParameters, conversationId, worker } = params;

    // 1. Get or create active conversation session scoped to worker
    const { id: activeConversationId } = await ConversationService.getOrCreateActiveConversation(
      worker.id,
      conversationId
    );

    // 2. Load context (recent turns, active household, active beneficiary)
    const conversationContext = await ConversationService.getConversationContext(
      worker.id,
      activeConversationId
    );

    // 3. Classify and validate intent with contextual awareness
    const validatedIntent = await this.classifyIntent({
      text,
      language,
      worker,
      conversationContext,
    });

    // 4. Resolve explicit voice confirmation if worker affirmed a pending draft
    let isConfirmed = confirmed;
    if (!isConfirmed && conversationContext?.pendingConfirmation) {
      if (
        this.classifier &&
        typeof (this.classifier as any).isVoiceConfirmation === 'function' &&
        (this.classifier as any).isVoiceConfirmation(text)
      ) {
        isConfirmed = true;
      }
    }

    // 5. Dispatch to domain dispatcher with worker and village isolation
    const dispatchResult = await DomainDispatcher.dispatch({
      intent: validatedIntent,
      worker,
      confirmed: isConfirmed,
      overrideParameters,
      language,
      conversationContext,
    });

    // 6. Format response for voice & UI
    const formatted = ResponseFormatter.formatResponse({
      status: dispatchResult.status,
      intent: validatedIntent.intent,
      data: dispatchResult.data,
      structuredIntent: validatedIntent,
      confirmed: isConfirmed,
      language,
      customMessage: dispatchResult.customMessage,
      clarificationQuestion: dispatchResult.clarificationQuestion,
    });

    // 6. Record turn history for persistent multi-turn conversational memory
    await ConversationService.recordTurn({
      conversationId: activeConversationId,
      workerId: worker.id,
      userTranscript: text,
      detectedIntent: validatedIntent.intent,
      resolvedHouseholdId: dispatchResult.resolvedHouseholdId || null,
      resolvedBeneficiaryId: dispatchResult.resolvedBeneficiaryId || null,
      systemResponse: formatted.spokenText || formatted.message,
      executionStatus: dispatchResult.status,
    });

    return {
      ...formatted,
      conversationId: activeConversationId,
    };
  }
}

// Export singleton instance for controller
export const orchestratorService = new OrchestratorService();
