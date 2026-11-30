import { IIntentClassifier, StructuredIntent, WorkerExecutionContext } from '../orchestrator.types';

export { IIntentClassifier, StructuredIntent, WorkerExecutionContext };

export interface ClassifierOptions {
  provider?: 'deterministic' | 'sarvam';
  apiKey?: string;
}
