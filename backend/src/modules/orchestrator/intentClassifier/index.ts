import { IIntentClassifier } from './classifier.interface';
import { DeterministicIntentClassifier } from './deterministicClassifier';
import { SarvamClassifierAdapter } from './sarvamAdapter';

export * from './classifier.interface';
export * from './deterministicClassifier';
export * from './sarvamAdapter';

/**
 * Factory function to retrieve the configured Intent Classifier.
 * In test mode or when no provider is explicitly set, defaults to the deterministic classifier.
 */
export function getIntentClassifier(provider?: 'deterministic' | 'sarvam'): IIntentClassifier {
  if (provider === 'sarvam') {
    return new SarvamClassifierAdapter();
  }
  return new DeterministicIntentClassifier();
}
