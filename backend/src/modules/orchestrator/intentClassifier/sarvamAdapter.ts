import {
  IIntentClassifier,
  StructuredIntent,
  WorkerExecutionContext,
} from '../orchestrator.types';
import { DeterministicIntentClassifier } from './deterministicClassifier';
import { SarvamLlmAdapter } from '../sarvamLlm/sarvamLlmAdapter';
import { structuredIntentSchema } from '../orchestrator.schema';

/**
 * Sarvam LLM Adapter for Intent Classification.
 * 
 * Provides an enterprise hybrid adapter for Sarvam AI models with a strict testing budget
 * and automatic kill switch.
 * In test mode or when no LLM call is required, safely uses the DeterministicIntentClassifier.
 */
export class SarvamClassifierAdapter implements IIntentClassifier {
  private apiKey: string | undefined;
  private fallbackClassifier: DeterministicIntentClassifier;
  private llmAdapter: SarvamLlmAdapter;

  constructor(apiKey?: string) {
    this.apiKey = apiKey || process.env.SARVAM_API_KEY;
    this.fallbackClassifier = new DeterministicIntentClassifier();
    this.llmAdapter = new SarvamLlmAdapter(this.apiKey);
  }

  public isConfigured(): boolean {
    return Boolean(this.apiKey && this.apiKey.trim().length > 0);
  }

  public async classify(input: {
    text: string;
    language?: string;
    workerContext?: WorkerExecutionContext;
  }): Promise<StructuredIntent> {
    try {
      // 1. Run deterministic classifier first
      const deterministicResult = await this.fallbackClassifier.classify(input);

      // If intent is confident and has key fields, return it directly (zero LLM cost)
      if (
        deterministicResult.confidence >= 0.85 &&
        deterministicResult.missingFields.length === 0
      ) {
        return structuredIntentSchema.parse(deterministicResult);
      }

      // 2. Otherwise invoke hybrid LLM extraction (governed by testing mode and budget kill switch)
      const hybridResult = await this.llmAdapter.extractStructuredIntent(input.text);
      return structuredIntentSchema.parse(hybridResult);
    } catch (err: any) {
      console.warn('Sarvam classification adapter fallback:', err?.message);
      const fallbackResult = await this.fallbackClassifier.classify(input);
      return structuredIntentSchema.parse(fallbackResult);
    }
  }
}
