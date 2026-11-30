import { env } from '../../../config/env';
import {
  structuredLlmExtractionSchema,
  StructuredLlmExtraction,
  BudgetUsageState,
} from './sarvamLlm.types';
import {
  StructuredIntent,
  IntentType,
  EntityType,
  ActionType,
} from '../orchestrator.types';
import { TranscriptNormalizer } from '../normalizer/transcriptNormalizer';

// In-memory budget tracker singleton
class SarvamBudgetTracker {
  private static instance: SarvamBudgetTracker;
  private state: BudgetUsageState = {
    currentSpentINR: 0,
    maxBudgetINR: 10.0, // Strict maximum testing budget of ₹10
    totalCalls: 0,
    totalInputTokens: 0,
    totalOutputTokens: 0,
    killSwitchTriggered: false,
  };

  private constructor() {}

  public static getInstance(): SarvamBudgetTracker {
    if (!SarvamBudgetTracker.instance) {
      SarvamBudgetTracker.instance = new SarvamBudgetTracker();
    }
    return SarvamBudgetTracker.instance;
  }

  public getState(): Readonly<BudgetUsageState> {
    return { ...this.state };
  }

  public canExecuteCall(): boolean {
    if (this.state.killSwitchTriggered) return false;
    if (this.state.currentSpentINR >= this.state.maxBudgetINR) {
      this.state.killSwitchTriggered = true;
      return false;
    }
    return true;
  }

  public recordUsage(model: string, inputTokens: number, outputTokens: number): void {
    // Sarvam LLM estimated pricing: ~₹0.0005 per 1k input tokens, ~₹0.0015 per 1k output tokens
    const costINR = (inputTokens / 1000) * 0.0005 + (outputTokens / 1000) * 0.0015;

    this.state.totalCalls += 1;
    this.state.totalInputTokens += inputTokens;
    this.state.totalOutputTokens += outputTokens;
    this.state.currentSpentINR += costINR;

    console.log(
      `[Sarvam Budget] Model: ${model} | In: ${inputTokens} | Out: ${outputTokens} | Cost: ₹${costINR.toFixed(4)} | Total Spent: ₹${this.state.currentSpentINR.toFixed(4)} / ₹${this.state.maxBudgetINR}`
    );

    if (this.state.currentSpentINR >= this.state.maxBudgetINR) {
      this.state.killSwitchTriggered = true;
      console.warn('[Sarvam Budget] STRICT LIMIT REACHED. Kill switch activated. Zero further live calls permitted.');
    }
  }

  public recordTtsUsage(model: string, charCount: number): void {
    // Sarvam Bulbul TTS pricing: ₹20 per 10,000 characters = ₹0.002 per character
    const costINR = charCount * 0.002;

    this.state.totalCalls += 1;
    this.state.totalInputTokens += charCount;
    this.state.currentSpentINR += costINR;

    console.log(
      `[Sarvam Budget] Model: ${model} | Chars: ${charCount} | Cost: ₹${costINR.toFixed(4)} | Total Spent: ₹${this.state.currentSpentINR.toFixed(4)} / ₹${this.state.maxBudgetINR}`
    );

    if (this.state.currentSpentINR >= this.state.maxBudgetINR) {
      this.state.killSwitchTriggered = true;
      console.warn('[Sarvam Budget] STRICT LIMIT REACHED. Kill switch activated. Zero further live calls permitted.');
    }
  }

  public tripKillSwitch(): void {
    this.state.killSwitchTriggered = true;
  }
}

export const sarvamBudgetTracker = SarvamBudgetTracker.getInstance();

export class SarvamLlmAdapter {
  private apiKey?: string;
  private isTestingMode: boolean;

  constructor(apiKey?: string) {
    this.apiKey = apiKey || env.SARVAM_API_KEY;
    // Default to AI testing mode unless explicitly overridden in production
    this.isTestingMode =
      process.env.SARVAM_AI_TESTING_MODE !== 'false' ||
      process.env.NODE_ENV === 'test' ||
      !this.apiKey;
  }

  /**
   * Extract structured intent and entities via hybrid approach:
   * Uses deterministic extraction first, and invokes LLM only when needed.
   * In testing/dev mode, always returns deterministic extraction without consuming live credits.
   */
  public async extractStructuredIntent(rawText: string): Promise<StructuredIntent> {
    const normalized = TranscriptNormalizer.normalize(rawText);

    // If deterministic parsing identified key fields with high confidence, skip LLM call
    const isConfidentDeterministic =
      Boolean(normalized.primaryHouseholdCode) &&
      (normalized.isCreateVisit || normalized.isCreateFollowUp);

    // In AI testing mode or when budget limit reached or in automated test runs, ALWAYS use mock/deterministic
    if (
      this.isTestingMode ||
      isConfidentDeterministic ||
      !sarvamBudgetTracker.canExecuteCall()
    ) {
      return this.buildDeterministicStructuredIntent(rawText, normalized);
    }

    // Live LLM extraction (Only invoked if authorized, outside test mode, and under ₹10 budget)
    try {
      const llmResult = await this.callLiveSarvamChat(rawText);
      return this.mapLlmResultToStructuredIntent(rawText, llmResult);
    } catch (err: any) {
      console.warn('[SarvamLlmAdapter] Fallback to deterministic extraction:', err.message);
      return this.buildDeterministicStructuredIntent(rawText, normalized);
    }
  }

  private async callLiveSarvamChat(rawText: string): Promise<StructuredLlmExtraction> {
    if (!sarvamBudgetTracker.canExecuteCall()) {
      throw new Error('Sarvam credit budget exhausted or kill switch active.');
    }

    const endpoint = 'https://api.sarvam.ai/v1/chat/completions';
    const model = 'sarvam-2b';

    const systemPrompt = `You are an expert entity extractor for VoiceSakhi, a voice assistant for ASHA healthcare workers in Telangana.
Extract the following JSON structure strictly from the user's spoken transcript. Return valid JSON only.
Schema:
{
  "intent": "CREATE_VISIT" | "CREATE_FOLLOW_UP" | "CREATE_HOUSEHOLD" | "REGISTER_BENEFICIARY" | "RETRIEVE_VISIT_HISTORY" | "RETRIEVE_PENDING_FOLLOW_UPS" | "RETRIEVE_WORKER_SUMMARY" | "SEARCH_HOUSEHOLDS" | "COMPLETE_FOLLOW_UP" | "CLARIFY" | "UNSUPPORTED",
  "entity": "visit" | "follow_up" | "household" | "beneficiary" | "worker_summary" | "clarification" | "general" | "unsupported",
  "action": "create" | "retrieve" | "update" | "complete" | "clarify" | "inform" | "reject",
  "householdIdentifier": string | null,
  "beneficiaryName": string | null,
  "landmark": string | null,
  "visitDate": string | null,
  "followUpDate": string | null,
  "visitSummary": string | null,
  "confidence": number,
  "missingFields": string[],
  "clarificationRequired": boolean,
  "clarificationQuestion": string | null
}`;

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'api-subscription-key': (this.apiKey || '').trim(),
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: rawText },
        ],
        temperature: 0.1,
        max_tokens: 256,
        response_format: { type: 'json_object' },
      }),
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) {
      throw new Error(`Sarvam LLM API returned ${res.status}: ${res.statusText}`);
    }

    const data: any = await res.json();
    const inputTokens = data?.usage?.prompt_tokens || 100;
    const outputTokens = data?.usage?.completion_tokens || 80;

    sarvamBudgetTracker.recordUsage(model, inputTokens, outputTokens);

    const content = data?.choices?.[0]?.message?.content || '{}';
    const parsed = JSON.parse(content);
    return structuredLlmExtractionSchema.parse(parsed);
  }

  private buildDeterministicStructuredIntent(
    rawText: string,
    norm: ReturnType<typeof TranscriptNormalizer.normalize>
  ): StructuredIntent {
    let intent: IntentType = IntentType.CLARIFY;
    let entity: EntityType = EntityType.CLARIFICATION;
    let action: ActionType = ActionType.CLARIFY;
    let confidence = 0.85;
    const missingFields: string[] = [];

    if (norm.isCreateVisit) {
      intent = IntentType.CREATE_VISIT;
      entity = EntityType.VISIT;
      action = ActionType.CREATE;
      confidence = norm.primaryHouseholdCode ? 0.95 : 0.75;
      if (!norm.primaryHouseholdCode && norm.landmarks.length === 0) {
        missingFields.push('householdCode');
      }
    } else if (norm.isCreateFollowUp) {
      intent = IntentType.CREATE_FOLLOW_UP;
      entity = EntityType.FOLLOW_UP;
      action = ActionType.CREATE;
      confidence = 0.9;
    }

    return {
      intent,
      entity,
      action,
      extractedParameters: {
        rawText,
        householdCode: norm.primaryHouseholdCode,
        householdCandidates: norm.householdCandidates,
        landmark: norm.landmarks[0],
        landmarks: norm.landmarks,
        beneficiaryName: norm.beneficiaryName,
        visitDate: norm.visitDate,
        dueDate: norm.followUpDate,
        followUpDate: norm.followUpDate,
        summary: norm.visitSummary,
      },
      confidence,
      missingFields,
      requiresConfirmation: action === ActionType.CREATE,
      clarificationQuestion:
        missingFields.length > 0
          ? 'Which household did you visit? Please specify the household code or location.'
          : null,
    };
  }

  private mapLlmResultToStructuredIntent(
    rawText: string,
    llm: StructuredLlmExtraction
  ): StructuredIntent {
    return {
      intent: llm.intent,
      entity: llm.entity,
      action: llm.action,
      extractedParameters: {
        rawText,
        householdCode: llm.householdIdentifier || undefined,
        beneficiaryName: llm.beneficiaryName || undefined,
        landmark: llm.landmark || undefined,
        visitDate: llm.visitDate || undefined,
        dueDate: llm.followUpDate || undefined,
        followUpDate: llm.followUpDate || undefined,
        summary: llm.visitSummary || undefined,
      },
      confidence: llm.confidence,
      missingFields: llm.missingFields,
      requiresConfirmation: llm.action === ActionType.CREATE || llm.action === ActionType.UPDATE || llm.action === ActionType.COMPLETE,
      clarificationQuestion: llm.clarificationQuestion || null,
    };
  }
}
