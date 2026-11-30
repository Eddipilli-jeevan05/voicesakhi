import {
  IIntentClassifier,
  StructuredIntent,
  IntentType,
  EntityType,
  ActionType,
  WorkerExecutionContext,
} from '../orchestrator.types';
import { TranscriptNormalizer } from '../normalizer/transcriptNormalizer';
import { ActiveConversationContext } from '../conversation/conversation.types';

/**
 * Deterministic rule-based intent classifier for VoiceSakhi.
 * Used for automated unit/integration tests and reliable offline parsing.
 * Supports Telugu, English, and mixed Telugu-English domain phrases.
 */
export class DeterministicIntentClassifier implements IIntentClassifier {
  public async classify(input: {
    text: string;
    language?: string;
    workerContext?: WorkerExecutionContext;
    conversationContext?: ActiveConversationContext;
  }): Promise<StructuredIntent> {
    const rawText = input.text.trim();
    const text = rawText.toLowerCase();
    const norm = TranscriptNormalizer.normalize(rawText);
    const convCtx = input.conversationContext || input.workerContext?.conversationContext;

    // ─── 1. Check for UNSUPPORTED Requests (Clinical decisions, diagnosis, prescriptions, general out-of-scope)
    if (this.isUnsupportedClinical(text)) {
      return {
        intent: IntentType.UNSUPPORTED,
        entity: EntityType.UNSUPPORTED,
        action: ActionType.REJECT,
        extractedParameters: { rawText },
        confidence: 0.95,
        missingFields: [],
        requiresConfirmation: false,
        clarificationQuestion: null,
      };
    }

    if (this.isUnsupportedGeneral(text)) {
      return {
        intent: IntentType.UNSUPPORTED,
        entity: EntityType.UNSUPPORTED,
        action: ActionType.REJECT,
        extractedParameters: { rawText },
        confidence: 0.9,
        missingFields: [],
        requiresConfirmation: false,
        clarificationQuestion: null,
      };
    }

    // ─── 2. GENERAL RESPONSE (Help, scope, supported capabilities)
    if (this.isGeneralHelp(text)) {
      return {
        intent: IntentType.GENERAL_RESPONSE,
        entity: EntityType.GENERAL,
        action: ActionType.INFORM,
        extractedParameters: { rawText },
        confidence: 0.9,
        missingFields: [],
        requiresConfirmation: false,
        clarificationQuestion: null,
      };
    }

    // ─── 2A. VOICE-FIRST CONFIRMATION & REJECTION RESUMPTION ───
    if (convCtx?.pendingConfirmation) {
      if (this.isVoiceConfirmation(text)) {
        const pendingIntentStr = convCtx.pendingConfirmation.intent || IntentType.CREATE_VISIT;
        const pendingIntent = (Object.values(IntentType).includes(pendingIntentStr as any)
          ? pendingIntentStr
          : IntentType.CREATE_VISIT) as IntentType;

        const entity =
          pendingIntent === IntentType.CREATE_VISIT || pendingIntent === IntentType.UPDATE_VISIT
            ? EntityType.VISIT
            : pendingIntent === IntentType.CREATE_FOLLOW_UP || pendingIntent === IntentType.COMPLETE_FOLLOW_UP || pendingIntent === IntentType.UPDATE_FOLLOW_UP
              ? EntityType.FOLLOW_UP
              : pendingIntent === IntentType.UPDATE_HOUSEHOLD || pendingIntent === IntentType.CREATE_HOUSEHOLD
                ? EntityType.HOUSEHOLD
                : EntityType.VISIT;

        const action = pendingIntent.startsWith('CREATE_')
          ? ActionType.CREATE
          : pendingIntent.startsWith('UPDATE_')
            ? ActionType.UPDATE
            : pendingIntent.startsWith('COMPLETE_')
              ? ActionType.COMPLETE
              : ActionType.CREATE;

        const draftTranscript = convCtx.pendingConfirmation?.userTranscript || '';
        const pendingAddress = this.extractAddress(draftTranscript);
        const pendingDate = this.extractDate(draftTranscript);
        const pendingTitle = this.extractFollowUpTitle(draftTranscript);
        const pendingSummary = this.extractVisitSummary(draftTranscript);

        return {
          intent: pendingIntent,
          entity,
          action,
          extractedParameters: {
            rawText,
            householdCode: convCtx.activeHouseholdCode || undefined,
            householdId: convCtx.activeHouseholdId || undefined,
            beneficiaryId: convCtx.activeBeneficiaryId || undefined,
            beneficiaryName: convCtx.activeBeneficiaryName || undefined,
            address: pendingAddress || undefined,
            dueDate: pendingDate || undefined,
            title: pendingTitle || undefined,
            summary: pendingSummary || undefined,
          },
          confidence: 0.98,
          missingFields: [],
          requiresConfirmation: true,
          clarificationQuestion: null,
        };
      }

      if (this.isVoiceRejection(text)) {
        return {
          intent: IntentType.GENERAL_RESPONSE,
          entity: EntityType.GENERAL,
          action: ActionType.INFORM,
          extractedParameters: { rawText },
          confidence: 0.95,
          missingFields: [],
          requiresConfirmation: false,
          clarificationQuestion: null,
        };
      }
    }

    // ─── 2B. CLARIFICATION ANSWER RESUMPTION ───
    if (
      convCtx?.pendingClarification &&
      !this.isExplicitSaveCommand(text) &&
      !norm.isCreateVisit &&
      !norm.isCreateFollowUp &&
      !text.includes('వెళ్లాను') &&
      !text.includes('visited')
    ) {
      const extractedHhCode = norm.primaryHouseholdCode || this.extractHouseholdCode(rawText);
      const lastIntent = convCtx.pendingClarification.intent;

      if (extractedHhCode && (lastIntent === IntentType.RETRIEVE_HOUSEHOLD || lastIntent === IntentType.SEARCH_HOUSEHOLDS || lastIntent === IntentType.CLARIFY)) {
        return {
          intent: IntentType.RETRIEVE_HOUSEHOLD,
          entity: EntityType.HOUSEHOLD,
          action: ActionType.RETRIEVE,
          extractedParameters: {
            rawText,
            householdCode: extractedHhCode,
          },
          confidence: 0.95,
          missingFields: [],
          requiresConfirmation: false,
          clarificationQuestion: null,
        };
      }
    }

    // ─── 2C. STANDALONE HOUSEHOLD CODE LOOKUP ───
    const standaloneHhCode = norm.primaryHouseholdCode || this.extractHouseholdCode(rawText);
    if (standaloneHhCode && text.replace(/[-\s_]/g, '') === standaloneHhCode.toLowerCase().replace(/[-\s_]/g, '')) {
      return {
        intent: IntentType.RETRIEVE_HOUSEHOLD,
        entity: EntityType.HOUSEHOLD,
        action: ActionType.RETRIEVE,
        extractedParameters: {
          rawText,
          householdCode: standaloneHhCode,
        },
        confidence: 0.95,
        missingFields: [],
        requiresConfirmation: false,
        clarificationQuestion: null,
      };
    }

    // ─── 3. RETRIEVAL INTENTS (Evaluated FIRST when query contains retrieval expressions without explicit save command)
    const isRetrieval = this.isRetrievalIntent(text);
    const isExplicitSave = this.isExplicitSaveCommand(text);

    if (isRetrieval && !isExplicitSave) {
      const retrievalResult = this.evaluateRetrievalIntents(rawText, text, norm, convCtx);
      if (retrievalResult) {
        return retrievalResult;
      }
    }

    // ─── 4. COMPLETE FOLLOW-UP
    if (
      text.includes('complete follow') ||
      text.includes('mark follow') ||
      text.includes('completed follow') ||
      text.includes('done with follow') ||
      text.includes('follow-up completed') ||
      text.includes('follow up completed') ||
      text.includes('followup completed') ||
      text.includes('ఫాలోఅప్ పూర్తయింది') ||
      text.includes('ఫాలో అప్ పూర్తయింది') ||
      text.includes('complete task')
    ) {
      const beneficiaryName = norm.beneficiaryName || this.extractBeneficiaryName(rawText);
      let title: string | undefined;

      const forMatch = rawText.match(/(?:follow-up|followup|follow up|task)\s+(?:for\s+)?["']?(.+?)["']?\s+(?:as\s+completed|completed|done)/i);
      const prefixMatch = rawText.match(/^(.+?)(?:\s+checkup)?\s+(?:follow-up|followup|follow up|task)\s+(?:completed|done|పూర్తయింది)/i);

      if (forMatch) {
        title = forMatch[1].trim();
      } else if (prefixMatch && !prefixMatch[1].toLowerCase().includes('mark') && !prefixMatch[1].toLowerCase().includes('complete')) {
        title = prefixMatch[1].trim();
      } else {
        const titleMatch = rawText.match(/(?:follow-up|followup|follow up|task)\s+(?:for\s+)?["']?([^"']+)["']?/i);
        const candidate = titleMatch ? titleMatch[1].trim() : undefined;
        if (candidate && !['completed', 'done', 'అని', 'మార్క్', 'పూర్తయింది'].some(w => candidate.toLowerCase().startsWith(w))) {
          title = candidate;
        }
      }

      if (!title && beneficiaryName) {
        title = beneficiaryName;
      }

      return {
        intent: IntentType.COMPLETE_FOLLOW_UP,
        entity: EntityType.FOLLOW_UP,
        action: ActionType.COMPLETE,
        extractedParameters: {
          rawText,
          title,
          beneficiaryName,
          status: 'completed',
        },
        confidence: 0.9,
        missingFields: title || beneficiaryName ? [] : ['title'],
        requiresConfirmation: true,
        clarificationQuestion: title || beneficiaryName ? null : 'Which follow-up task would you like to mark as completed?',
      };
    }

    // ─── 4. UPDATE OPERATIONS
    if (this.isUpdateIntent(text)) {
      // 4A. Visit Update:
      // Commands like: "update this visit", "ఈ visit-ని update చేయి", "update visit for HH-001",
      // "నేను వెళ్ళాను ... visit update చేయి", "విజిట్ వివరాలు మార్చు"
      const hasVisitKeyword =
        text.includes('visit') ||
        text.includes('విజిట్') ||
        text.includes('సందర్శన');

      const hasVisitContext =
        text.includes('వెళ్లాను') ||
        text.includes('వెళ్ళాను') ||
        text.includes('visited');

      if (hasVisitKeyword || (hasVisitContext && (text.includes('update') || text.includes('మార్చు') || text.includes('సవరించు') || text.includes('అప్‌డేట్')))) {
        const hhCode = this.extractHouseholdCode(rawText) || norm.primaryHouseholdCode || convCtx?.activeHouseholdCode || undefined;
        const summary = this.extractVisitSummary(rawText) || norm.visitSummary;
        return {
          intent: IntentType.UPDATE_VISIT,
          entity: EntityType.VISIT,
          action: ActionType.UPDATE,
          extractedParameters: {
            rawText,
            householdCode: hhCode || undefined,
            summary: summary || undefined,
            householdCandidates: norm.householdCandidates,
            beneficiaryName: norm.beneficiaryName || this.extractBeneficiaryName(rawText),
          },
          confidence: 0.90,
          missingFields: hhCode ? [] : ['householdCode'],
          requiresConfirmation: true,
          clarificationQuestion: hhCode ? null : 'Which household visit would you like to update?',
        };
      }

      // 4B. Follow-up Update
      if (text.includes('follow') || text.includes('due date') || text.includes('ఫాలో') || text.includes('డ్యూ డేట్')) {
        const dateMatch = this.extractDate(rawText);
        return {
          intent: IntentType.UPDATE_FOLLOW_UP,
          entity: EntityType.FOLLOW_UP,
          action: ActionType.UPDATE,
          extractedParameters: {
            rawText,
            dueDate: dateMatch,
          },
          confidence: 0.85,
          missingFields: dateMatch ? [] : ['dueDate'],
          requiresConfirmation: true,
          clarificationQuestion: dateMatch ? null : 'What is the updated due date for the follow-up?',
        };
      }

      // 4C. Explicit Household Address Update
      // Requirement: A household address update must only happen when the user explicitly requests an address/location change.
      // Mere presence of "household" or "ఇల్లు" must NEVER trigger an address update.
      const isExplicitAddressUpdate =
        text.includes('address') ||
        text.includes('చిరునామా') ||
        text.includes('location') ||
        text.includes('నివాసం');

      if (isExplicitAddressUpdate) {
        const hhCode = this.extractHouseholdCode(rawText) || norm.primaryHouseholdCode || convCtx?.activeHouseholdCode || undefined;
        const address = this.extractAddress(rawText);
        return {
          intent: IntentType.UPDATE_HOUSEHOLD,
          entity: EntityType.HOUSEHOLD,
          action: ActionType.UPDATE,
          extractedParameters: {
            rawText,
            householdCode: hhCode || undefined,
            address,
          },
          confidence: 0.85,
          missingFields: hhCode && address ? [] : !hhCode ? ['householdCode'] : ['address'],
          requiresConfirmation: true,
          clarificationQuestion: !hhCode
            ? 'Which household code would you like to update?'
            : !address
              ? 'What is the updated address for the household?'
              : null,
        };
      }

      // 4D. Ambiguous Update Request
      // Requirement: If the requested update target is unclear, ask a clarification question. Never guess.
      const isTelugu = norm.normalizedText.includes('తెలుగు') || /[\u0C00-\u0C7F]/.test(rawText);
      return {
        intent: IntentType.CLARIFY,
        entity: EntityType.CLARIFICATION,
        action: ActionType.CLARIFY,
        extractedParameters: { rawText },
        confidence: 0.85,
        missingFields: ['target'],
        requiresConfirmation: false,
        clarificationQuestion: isTelugu
          ? 'మీరు దేనిని అప్‌డేట్ చేయాలనుకుంటున్నారు? మీరు విజిట్, ఫాలో-అప్ లేదా ఇంటి చిరునామాను అప్‌డేట్ చేయవచ్చు.'
          : 'What would you like to update? You can update a visit, follow-up, or household address.',
      };
    }

    // ─── 5. CREATE OPERATIONS (Evaluated only when NOT a retrieval query or when explicit save is commanded)
    const isVisitSave = this.isExplicitVisitSaveCommand(text);
    const isFollowUpSave = this.isExplicitFollowUpCommand(text);

    // 5A. Create Follow-up ("Create follow up", "Schedule follow up", "schedule చేయాలి", "ఫాలోఅప్ రాయ్", "follow-up పెట్టు")
    if (
      (!isRetrieval || isFollowUpSave) &&
      !norm.isCreateVisit &&
      !text.includes('visited') &&
      !text.includes('వెళ్లాను') &&
      (norm.isCreateFollowUp ||
        isFollowUpSave ||
        (text.includes('follow') && (text.includes('create') || text.includes('schedule') || text.includes('new') || text.includes('పెట్టు')))) &&
      !text.includes('complete') &&
      !text.includes('mark')
    ) {
      const title = this.extractFollowUpTitle(rawText) || (norm.beneficiaryName ? `Checkup for ${norm.beneficiaryName}` : undefined);
      const dueDate = this.extractDate(rawText) || norm.followUpDate;
      let hhCode = this.extractHouseholdCode(rawText);
      let name = norm.beneficiaryName || this.extractBeneficiaryName(rawText);

      // Contextual Recall for Follow-up:
      if (!hhCode && convCtx?.activeHouseholdCode) {
        hhCode = convCtx.activeHouseholdCode;
      }
      if (!name && this.isAnaphoraBeneficiary(text) && convCtx?.activeBeneficiaryName) {
        name = convCtx.activeBeneficiaryName;
      }

      return {
        intent: IntentType.CREATE_FOLLOW_UP,
        entity: EntityType.FOLLOW_UP,
        action: ActionType.CREATE,
        extractedParameters: {
          rawText,
          title: title || (name ? `Follow-up for ${name}` : undefined),
          dueDate,
          householdCode: hhCode,
          beneficiaryName: name,
        },
        confidence: dueDate ? 0.95 : 0.75,
        missingFields: !dueDate ? ['dueDate'] : [],
        requiresConfirmation: true,
        clarificationQuestion: !dueDate ? 'When is the follow-up task due?' : null,
      };
    }

    // 5B. Create Visit ("Log visit", "Record visit", "visited household", "విజిట్ నమోదు", "వెళ్లాను", "ఆ ఇంటికి visit save చెయ్యి")
    if (
      !isFollowUpSave &&
      (!isRetrieval || isVisitSave) &&
      (norm.isCreateVisit ||
        isVisitSave ||
        text.includes('visited household') ||
        text.includes('విజిట్ నమోదు') ||
        (text.includes('visit') &&
          (text.includes('save') ||
            text.includes('summary') ||
            text.includes('with summary') ||
            text.includes('checkup') ||
            text.includes('చేయి') ||
            text.includes('చెయ్యి') ||
            text.includes('చెయ్యాలి') ||
            text.includes('చేయాలి'))))
    ) {
      let hhCode = norm.primaryHouseholdCode || this.extractHouseholdCode(rawText);
      let summary = norm.visitSummary || this.extractVisitSummary(rawText);
      const visitDate = norm.visitDate || this.extractDate(rawText) || new Date().toISOString();
      let beneficiaryName = norm.beneficiaryName || this.extractBeneficiaryName(rawText);
      const landmark = norm.landmarks[0] || this.extractAddress(rawText);
      const dueDate = norm.followUpDate;

      // Contextual Recall for Visit:
      const isAnaphoraHh = this.isAnaphoraHousehold(text);
      let householdId: string | undefined = undefined;

      if (!hhCode && (isAnaphoraHh || !landmark) && convCtx?.activeHouseholdCode) {
        hhCode = convCtx.activeHouseholdCode;
        householdId = convCtx.activeHouseholdId || undefined;
      }

      if (!beneficiaryName && this.isAnaphoraBeneficiary(text) && convCtx?.activeBeneficiaryName) {
        beneficiaryName = convCtx.activeBeneficiaryName;
      }

      if (!summary && isVisitSave) {
        summary = 'Regular home visit';
      }

      if (!hhCode && !landmark && !summary) {
        return {
          intent: IntentType.CLARIFY,
          entity: EntityType.CLARIFICATION,
          action: ActionType.CLARIFY,
          extractedParameters: { rawText },
          confidence: 0.8,
          missingFields: ['householdCode', 'summary'],
          requiresConfirmation: false,
          clarificationQuestion: 'Which household did you visit and what was the summary of the checkup?',
        };
      }

      const missing: string[] = [];
      if (!hhCode && !landmark) missing.push('householdCode');
      if (!summary) missing.push('summary');

      return {
        intent: IntentType.CREATE_VISIT,
        entity: EntityType.VISIT,
        action: ActionType.CREATE,
        extractedParameters: {
          rawText,
          householdCode: hhCode,
          householdId,
          householdCandidates: norm.householdCandidates,
          landmark,
          landmarks: norm.landmarks,
          beneficiaryName,
          summary: summary || 'Regular visit',
          visitDate,
          dueDate,
          followUpDate: dueDate,
          language: input.language || 'te',
        },
        confidence: missing.length === 0 ? 0.95 : 0.75,
        missingFields: missing,
        requiresConfirmation: true,
        clarificationQuestion: missing.length > 0 ? `Please provide the ${missing.join(' and ')} for the visit.` : null,
      };
    }

    // 5C. Create Household ("Register household", "New household", "కొత్త ఇల్లు నమోదు")
    if (
      (text.includes('register household') ||
        text.includes('create household') ||
        text.includes('new household') ||
        text.includes('add household') ||
        text.includes('కొత్త ఇల్లు నమోదు') ||
        (text.includes('household') && (text.includes('register') || text.includes('create') || text.includes('new')))) &&
      !text.includes('search') &&
      !text.includes('find') &&
      !text.includes('show') &&
      !text.includes('how many') &&
      !text.includes('count') &&
      !text.includes('list')
    ) {
      const hhCode = this.extractHouseholdCode(rawText);
      const address = this.extractAddress(rawText);

      const missing: string[] = [];
      if (!address) missing.push('address');

      return {
        intent: IntentType.CREATE_HOUSEHOLD,
        entity: EntityType.HOUSEHOLD,
        action: ActionType.CREATE,
        extractedParameters: {
          rawText,
          householdCode: hhCode,
          address: address || undefined,
        },
        confidence: 0.88,
        missingFields: missing,
        requiresConfirmation: true,
        clarificationQuestion: missing.length > 0 ? 'What is the address or landmark for the new household?' : null,
      };
    }

    // 5D. Register Beneficiary ("Add member", "Register beneficiary", "లబ్ధిదారుడిని చేర్చు")
    if (
      (text.includes('register beneficiary') ||
        text.includes('add beneficiary') ||
        text.includes('add member') ||
        text.includes('లబ్ధిదారుడిని చేర్చు') ||
        (text.includes('beneficiary') && (text.includes('add') || text.includes('register') || text.includes('create')))) &&
      !text.includes('details') &&
      !text.includes('show') &&
      !text.includes('info') &&
      !text.includes('how many') &&
      !text.includes('count') &&
      !text.includes('list')
    ) {
      const hhCode = this.extractHouseholdCode(rawText);
      const name = this.extractBeneficiaryName(rawText);
      const gender = this.extractGender(rawText);

      const missing: string[] = [];
      if (!name) missing.push('fullName');

      return {
        intent: IntentType.REGISTER_BENEFICIARY,
        entity: EntityType.BENEFICIARY,
        action: ActionType.CREATE,
        extractedParameters: {
          rawText,
          fullName: name,
          beneficiaryName: name,
          householdCode: hhCode,
          gender,
        },
        confidence: 0.88,
        missingFields: missing,
        requiresConfirmation: true,
        clarificationQuestion: missing.length > 0 ? 'What is the full name of the beneficiary?' : null,
      };
    }

    // ─── 6. RETRIEVAL OPERATIONS
    // ─── 6. RETRIEVAL OPERATIONS (Fallback for any retrieval not matched in Section 3)
    const fallbackRetrieval = this.evaluateRetrievalIntents(rawText, text, norm, convCtx);
    if (fallbackRetrieval) {
      return fallbackRetrieval;
    }

    // ─── 7. Default fallback: CLARIFY with low confidence
    return {
      intent: IntentType.CLARIFY,
      entity: EntityType.CLARIFICATION,
      action: ActionType.CLARIFY,
      extractedParameters: { rawText },
      confidence: 0.4,
      missingFields: ['operation'],
      requiresConfirmation: false,
      clarificationQuestion: 'Could you please clarify your request? You can record visits, search households, view follow-ups, or check summaries.',
    };
  }

  // ─── Extraction Helper Methods ───

  private isUnsupportedClinical(text: string): boolean {
    const clinicalTerms = [
      'prescribe',
      'prescription',
      'medicine for',
      'medication for',
      'dosage',
      'diagnose',
      'diagnosis',
      'cure for',
      'drug for',
      'treatment for',
      'మందులు',
      'చికిత్స',
      'వ్యాధి నిర్ధారణ',
      'డోసేజ్',
    ];
    return clinicalTerms.some((term) => text.includes(term));
  }

  private isUnsupportedGeneral(text: string): boolean {
    const generalTerms = [
      'weather',
      'cricket',
      'movie',
      'prime minister',
      'president',
      'stock price',
      'crypto',
      'climate',
      'capital of',
    ];
    return generalTerms.some((term) => text.includes(term));
  }

  private isGeneralHelp(text: string): boolean {
    const helpTerms = [
      'how to use',
      'how do i use',
      'what can you do',
      'what can i do',
      'help me',
      'voicesakhi instructions',
      'ఎలా ఉపయోగించాలి',
      'సహాయం',
    ];
    return helpTerms.some((term) => text.includes(term));
  }

  private isUpdateIntent(text: string): boolean {
    return (
      text.includes('update') ||
      text.includes('change') ||
      text.includes('modify') ||
      text.includes('reschedule') ||
      text.includes('మార్చు') ||
      text.includes('సవరించు') ||
      text.includes('అప్‌డేట్') ||
      text.includes('అప్డేట్')
    );
  }

  private extractHouseholdCode(text: string): string | undefined {
    const candidates = TranscriptNormalizer.extractHouseholdCandidates(text);
    if (candidates.length > 0) {
      return candidates[0];
    }
    const match = text.match(/\b(HH[-\s]?[A-Za-z0-9-]+)\b/i);
    if (match) {
      return match[1].replace(/\s+/g, '-').toUpperCase();
    }
    return undefined;
  }

  private extractBeneficiaryName(text: string): string | undefined {
    const candidate = TranscriptNormalizer.extractBeneficiary(text);
    if (candidate) return candidate;

    const possessive = text.match(/\b([A-Z][a-z0-9-]+)'s\b/);
    if (possessive) return possessive[1];

    const isNotPersonName = (candidateStr: string): boolean => {
      const lower = candidateStr.toLowerCase().trim();
      return (
        ['household', 'visit', 'follow', 'pending', 'all', 'the', 'this', 'history', 'records', 'record', 'details', 'info', 'information', 'checkup', 'notes', 'summary'].includes(lower) ||
        lower.startsWith('hh-') ||
        lower.startsWith('hh ') ||
        lower.startsWith('hh') ||
        lower.includes('verify') ||
        Boolean(this.extractHouseholdCode(candidateStr))
      );
    };

    const forName = text.match(/(?:for|beneficiary|member|of)\s+([A-Z][a-z0-9-]+(?:\s+[A-Z0-9][a-z0-9-]+)?)/i);
    if (forName) {
      const cand = forName[1].trim();
      if (!isNotPersonName(cand)) {
        return cand;
      }
    }

    const nameDetails = text.match(/^([A-Z][a-z0-9-]+(?:\s+[A-Z0-9][a-z0-9-]+)?)\s+(?:details|info|వివరాలు|గురించి|రికార్డు)/i);
    if (nameDetails) {
      const cand = nameDetails[1].trim();
      if (!isNotPersonName(cand)) {
        return cand;
      }
    }

    return undefined;
  }

  private extractAddress(text: string): string | undefined {
    // 1. Explicit new address pattern: "new address: <address>", "new address is <address>", "address to <address>"
    const explicitMatch = text.match(
      /(?:new\s+address(?:\s+is)?(?:\s*:)?|address\s+to|కొత్త\s+చిరునామా(?:\s*:)?)\s+([A-Za-z0-9\s,-]+?)(?:\s+(?:for|with|due|by)|\.|$)/i
    );
    if (explicitMatch) {
      const addr = explicitMatch[1].trim();
      if (addr.length > 2) return addr;
    }

    // 1b. "... to <new address>" pattern: "Change address of HH-001 to Main Road"
    const toMatch = text.match(/(?:to|into)\s+([A-Za-z0-9\s,-]+?)(?:\s+(?:for|with|due|by)|\.|$)/i);
    if (toMatch) {
      const addr = toMatch[1].trim();
      if (
        addr.length > 2 &&
        !addr.toLowerCase().startsWith('hh-') &&
        !addr.toLowerCase().startsWith('household') &&
        !addr.toLowerCase().startsWith('the')
      ) {
        return addr;
      }
    }

    // 1c. Telugu "... గా మార్చు" pattern: "చిరునామా Main Road గా మార్చు"
    const teToMatch = text.match(/(?:చిరునామా|అడ్రస్)\s+(?:ను\s+)?([A-Za-z0-9\s,-]+?)\s+గా\s*(?:మార్చు|సవరించు|అప్‌డేట్)/i);
    if (teToMatch) {
      const addr = teToMatch[1].trim();
      if (addr.length > 2) return addr;
    }

    // 2. Generic prepositional match
    const match = text.match(/(?:at|address|in|near)\s+([A-Za-z0-9\s,-]+?)(?:\s+(?:for|with|due|by)|\.|$)/i);
    if (match) {
      const addr = match[1].trim();
      if (
        addr.length > 2 &&
        !addr.toLowerCase().startsWith('household') &&
        !addr.toLowerCase().startsWith('update')
      ) {
        return addr;
      }
    }

    // 3. Landmarks fallback
    const landmarks = TranscriptNormalizer.extractLandmarks(text);
    if (landmarks.length > 0) return landmarks[0];

    return undefined;
  }

  private extractVisitSummary(text: string): string | undefined {
    const normalizedSummary = TranscriptNormalizer.extractVisitSummary(text);
    if (normalizedSummary && normalizedSummary !== 'Household health checkup visit') {
      return normalizedSummary;
    }

    const match = text.match(/(?:summary|details|notes|checkup|for)\s+([A-Za-z0-9\s,-]+?)(?:\s+(?:on|at|by|due)|\.|$)/i);
    if (match) {
      const summary = match[1].trim();
      if (summary.length > 2) return summary;
    }
    if (text.toLowerCase().includes('anc')) return 'ANC checkup';
    if (text.toLowerCase().includes('pnc')) return 'PNC checkup';
    if (text.toLowerCase().includes('immunization') || text.toLowerCase().includes('vaccination')) return 'Immunization tracking';
    return normalizedSummary;
  }

  private extractFollowUpTitle(text: string): string | undefined {
    // e.g. "title BP monitoring", "for Radha title BP monitoring"
    const titleKeyword = text.match(/title\s+([^,\n.]+?)(?:\s+(?:due|on|by|at)|\.|$)/i);
    if (titleKeyword) {
      return titleKeyword[1].trim();
    }

    const match = text.match(/(?:follow-up|follow up|followup|remind(?:er)?)\s+(?:for|to|about)?\s*["']?([^"'\n,.]+?)["']?(?:\s+(?:due|on|by|at)|\.|$)/i);
    if (match) {
      const title = match[1].trim();
      if (title.length > 2) return title;
    }
    return undefined;
  }

  private extractDate(text: string): string | undefined {
    const { followUpDate, visitDate } = TranscriptNormalizer.extractDates(text);
    if (followUpDate) return followUpDate;
    if (visitDate) return visitDate;

    const lower = text.toLowerCase();
    const now = new Date();

    if (lower.includes('tomorrow')) {
      const d = new Date(now.getTime() + 24 * 60 * 60 * 1000);
      return d.toISOString();
    }
    if (lower.includes('next week')) {
      const d = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
      return d.toISOString();
    }
    if (lower.includes('in two weeks') || lower.includes('2 weeks')) {
      const d = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);
      return d.toISOString();
    }
    if (lower.includes('yesterday')) {
      const d = new Date(now.getTime() - 24 * 60 * 60 * 1000);
      return d.toISOString();
    }
    if (lower.includes('today')) {
      return now.toISOString();
    }

    const isoMatch = text.match(/\b\d{4}-\d{2}-\d{2}\b/);
    if (isoMatch) {
      return new Date(isoMatch[0]).toISOString();
    }
    return undefined;
  }

  private extractGender(text: string): 'Female' | 'Male' | 'Other' | undefined {
    const lower = text.toLowerCase();
    if (lower.includes('female') || lower.includes('woman') || lower.includes('girl') || lower.includes('మహిళ') || lower.includes('ఆడ')) {
      return 'Female';
    }
    if (lower.includes('male') || lower.includes('man') || lower.includes('boy') || lower.includes('పురుష') || lower.includes('మగ')) {
      return 'Male';
    }
    if (lower.includes('other')) {
      return 'Other';
    }
    return undefined;
  }

  private isRetrievalIntent(text: string): boolean {
    return (
      // Telugu retrieval keywords & expressions
      text.includes('వివరాలు చూపించు') ||
      text.includes('వివరాలు చెప్పు') ||
      text.includes('వివరాలు కావాలి') ||
      text.includes('వివరాలు') ||
      text.includes('చూపించు') ||
      text.includes('చెప్పు') ||
      text.includes('కావాలి') ||
      text.includes('వెతుకు') ||
      text.includes('ఎన్ని ఉన్నాయి') ||
      text.includes('ఎప్పుడు ఉంది') ||
      text.includes('ఉందా') ||
      text.includes('ఉన్నాయా') ||
      text.includes('ఏమైనా పెండింగ్') ||
      text.includes('పెండింగ్') ||
      text.includes('మునుపటి') ||
      text.includes('చరిత్ర') ||
      text.includes('చూడు') ||
      // English retrieval keywords & expressions
      text.includes('what about') ||
      text.includes('what are') ||
      text.includes('show me details') ||
      text.includes('details show me') ||
      text.includes('show details') ||
      text.includes('show me') ||
      text.includes('show') ||
      text.includes('find household') ||
      text.includes('find') ||
      text.includes('get household information') ||
      text.includes('get details') ||
      text.includes('get info') ||
      text.includes('get') ||
      text.includes('search for') ||
      text.includes('search') ||
      text.includes('tell me about') ||
      text.includes('tell me') ||
      text.includes('what are the details') ||
      text.includes('what are') ||
      text.includes('retrieve') ||
      text.includes('list pending follow-ups') ||
      text.includes('list pending') ||
      text.includes('list') ||
      text.includes('previous') ||
      text.includes('past') ||
      text.includes('history') ||
      text.includes('how many') ||
      text.includes('is there') ||
      text.includes('any pending') ||
      text.includes('stats') ||
      text.includes('overview') ||
      text.includes('details') ||
      text.includes('info')
    );
  }

  private isAnaphoraHousehold(text: string): boolean {
    return (
      text.includes('ఆ ఇంటికి') ||
      text.includes('ఆ ఇంట్లో') ||
      text.includes('ఆ ఇల్లు') ||
      text.includes('ఆ ఇంటి') ||
      text.includes('అదే ఇంటికి') ||
      text.includes('అదే ఇంట్లో') ||
      text.includes('అదే ఇల్లు') ||
      text.includes('దాని లబ్ధిదారులు') ||
      text.includes('ఆ అడ్రస్') ||
      text.includes('ఆ చిరునామా') ||
      text.includes('that house') ||
      text.includes('that household') ||
      text.includes('this house') ||
      text.includes('this household') ||
      text.includes('same house') ||
      text.includes('same household') ||
      text.includes('to that house') ||
      text.includes('for that house') ||
      text.includes('its beneficiaries') ||
      text.includes('about its') ||
      text.includes('address again') ||
      text.includes('address of that') ||
      text.includes('address of this')
    );
  }

  private isAnaphoraBeneficiary(text: string): boolean {
    return (
      text.includes('ఆమెకు') ||
      text.includes('ఆమెకి') ||
      text.includes('ఆమె') ||
      text.includes('అతనికి') ||
      text.includes('అతడికి') ||
      text.includes('for her') ||
      text.includes('to her') ||
      text.includes('for him') ||
      text.includes('to him')
    );
  }

  public isVoiceConfirmation(text: string): boolean {
    const clean = text.toLowerCase().trim().replace(/[.,!?;:]/g, '');

    // Never treat a new explicit creation/update command as a confirmation of a prior draft
    if (
      clean.includes('for that house') ||
      clean.includes('with bp') ||
      clean.includes('save a visit') ||
      clean.includes('save visit') ||
      clean.includes('save a follow') ||
      clean.includes('save follow') ||
      clean.includes('save new address') ||
      clean.includes('save this address') ||
      (clean.split(/\s+/).length > 4 && (clean.includes('visit') || clean.includes('house') || clean.includes('follow') || clean.includes('address')))
    ) {
      return false;
    }

    const affirmations = [
      'yes',
      'confirm',
      'save',
      'save it',
      'yes save it',
      'yes confirm',
      'confirm it',
      'confirm and save',
      'yes confirm and save',
      'please save it',
      'please save',
      'అవును',
      'సేవ్ చేయి',
      'సేవ్ చేయ్',
      'సేవ్ చెయ్యి',
      'అవును సేవ్ చేయి',
      'అవును సేవ్ చెయ్యి',
      'సరే',
      'ధృవీకరించు',
      'కన్ఫర్మ్',
      'ఖరారు చేయి',
      'నమోదు చేయి',
    ];
    if (affirmations.includes(clean)) return true;
    if (
      (clean.includes('confirm') || clean.includes('save') || clean.includes('సేవ్') || clean.includes('ధృవీకరించు')) &&
      !clean.includes('no') &&
      !clean.includes('dont') &&
      !clean.includes("don't") &&
      !clean.includes('వద్దు') &&
      !clean.includes('change') &&
      !clean.includes('మార్చు')
    ) {
      return true;
    }
    if ((clean.startsWith('yes') || clean.startsWith('అవును')) && !clean.includes('change') && !clean.includes('వద్దు')) {
      return true;
    }
    return false;
  }

  public isVoiceRejection(text: string): boolean {
    const clean = text.toLowerCase().trim().replace(/[.,!?;:]/g, '');
    const rejections = [
      'no',
      'cancel',
      'dont save',
      "don't save",
      'stop',
      'వద్దు',
      'రద్దు చేయి',
      'వద్దు సేవ్ చేయకు',
      'సేవ్ చేయవద్దు',
      'సేవ్ చేయొద్దు',
    ];
    if (rejections.includes(clean)) return true;
    if (clean.startsWith('no') || clean.startsWith('cancel') || clean.startsWith('వద్దు') || clean.startsWith('రద్దు')) {
      return true;
    }
    return false;
  }

  private isExplicitVisitSaveCommand(text: string): boolean {
    return (
      text.includes('save this visit') ||
      text.includes('save visit') ||
      text.includes('visit save') ||
      text.includes('record this visit') ||
      text.includes('record visit') ||
      text.includes('log this visit') ||
      text.includes('log visit') ||
      text.includes('log a visit') ||
      text.includes('create visit') ||
      text.includes('విజిట్ నమోదు') ||
      text.includes('నమోదు చేయ్') ||
      text.includes('నమోదు చేయి') ||
      text.includes('నమోదు చెయ్యి') ||
      text.includes('సేవ్ చేయ్') ||
      text.includes('సేవ్ చేయి') ||
      text.includes('సేవ్ చెయ్యి') ||
      text.includes('సేవ్ చెయ్యాలి') ||
      text.includes('సేవ్ చేయాలి') ||
      text.includes('విజిట్ సేవ్') ||
      (text.includes('visit') &&
        (text.includes('save') ||
          text.includes('చేయి') ||
          text.includes('చెయ్యి') ||
          text.includes('చెయ్యాలి') ||
          text.includes('చేయాలి')))
    );
  }

  private isExplicitFollowUpCommand(text: string): boolean {
    return (
      text.includes('create follow') ||
      text.includes('schedule follow') ||
      text.includes('schedule చేయాలి') ||
      text.includes('షెడ్యూల్ చేయాలి') ||
      text.includes('షెడ్యూల్ చెయ్యి') ||
      text.includes('షెడ్యూల్ చేయి') ||
      text.includes('add follow') ||
      text.includes('remind me') ||
      text.includes('ఫాలోఅప్ రాయ్') ||
      text.includes('ఫాలో అప్ షెడ్యూల్') ||
      text.includes('ఫాలోఅప్ పెట్టు') ||
      text.includes('ఫాలో అప్ పెట్టు') ||
      text.includes('follow-up పెట్టు') ||
      text.includes('follow up పెట్టు') ||
      (text.includes('పెట్టు') && (text.includes('follow') || text.includes('ఫాలో')))
    );
  }

  private isExplicitSaveCommand(text: string): boolean {
    return (
      this.isExplicitVisitSaveCommand(text) ||
      this.isExplicitFollowUpCommand(text) ||
      text.includes('create household') ||
      text.includes('register household') ||
      text.includes('register beneficiary') ||
      text.includes('కొత్త ఇల్లు నమోదు') ||
      text.includes('కొత్త లబ్ధిదారు')
    );
  }

  private evaluateRetrievalIntents(
    rawText: string,
    text: string,
    norm: any,
    convCtx?: ActiveConversationContext
  ): StructuredIntent | null {
    // 1. Visit History ("Show me Radha's previous visits", "Previous visits for HH-001", "When was the last visit?", etc.)
    if (
      text.includes('previous visit') ||
      text.includes('visit history') ||
      text.includes('past visit') ||
      text.includes('last visit') ||
      text.includes('when was the last visit') ||
      text.includes('previous recorded') ||
      text.includes('record previously') ||
      text.includes('recorded previously') ||
      text.includes('visits of') ||
      text.includes('visits for') ||
      text.includes('మునుపటి విజిట్స్') ||
      text.includes('విజిట్ చరిత్ర') ||
      text.includes('ఎప్పుడు జరిగింది') ||
      text.includes('చివరి విజిట్') ||
      text.includes('గత విజిట్') ||
      (text.includes('visit') &&
        (text.includes('when') ||
          text.includes('last') ||
          text.includes('previous') ||
          text.includes('history') ||
          text.includes('ఎప్పుడు') ||
          text.includes('జరిగింది'))) ||
      (text.includes('visits') && (text.includes('show') || text.includes('list') || text.includes('చూపించు')))
    ) {
      const hhCode =
        this.extractHouseholdCode(rawText) ||
        (this.isAnaphoraHousehold(text) && convCtx?.activeHouseholdCode
          ? convCtx.activeHouseholdCode
          : convCtx?.activeHouseholdCode || undefined);
      const name =
        this.extractBeneficiaryName(rawText) ||
        (this.isAnaphoraBeneficiary(text) && convCtx?.activeBeneficiaryName
          ? convCtx.activeBeneficiaryName
          : undefined);

      return {
        intent: IntentType.RETRIEVE_VISIT_HISTORY,
        entity: EntityType.VISIT,
        action: ActionType.RETRIEVE,
        extractedParameters: {
          rawText,
          householdCode: hhCode,
          householdId: convCtx?.activeHouseholdId || undefined,
          beneficiaryName: name,
        },
        confidence: 0.95,
        missingFields: [],
        requiresConfirmation: false,
        clarificationQuestion: null,
      };
    }

    // 2. Pending / Overdue Follow-ups ("Pending follow ups", "due follow ups", "What follow-up is pending for her?", etc.)
    if (
      (text.includes('follow') || text.includes('ఫాలో') || text.includes('checkup') || text.includes('చెకప్')) &&
      (text.includes('pending') ||
        text.includes('due') ||
        text.includes('overdue') ||
        text.includes('పెండింగ్') ||
        text.includes('ఉన్నాయా') ||
        text.includes('for her') ||
        text.includes('to her') ||
        text.includes('ఆమెకు') ||
        text.includes('ఆమెకి') ||
        text.includes('అతనికి') ||
        text.includes('ఏ ఫాలోఅప్') ||
        text.includes('ఏముంది') ||
        text.includes('ఏమైనా పెండింగ్')) &&
      !text.includes('create') &&
      !text.includes('schedule') &&
      !text.includes('add')
    ) {
      const benName =
        this.extractBeneficiaryName(rawText) ||
        (this.isAnaphoraBeneficiary(text) && convCtx?.activeBeneficiaryName
          ? convCtx.activeBeneficiaryName
          : undefined);

      return {
        intent: IntentType.RETRIEVE_PENDING_FOLLOW_UPS,
        entity: EntityType.FOLLOW_UP,
        action: ActionType.RETRIEVE,
        extractedParameters: {
          rawText,
          status: 'pending',
          beneficiaryName: benName,
        },
        confidence: 0.95,
        missingFields: [],
        requiresConfirmation: false,
        clarificationQuestion: null,
      };
    }

    // 3. General Follow-ups list or checkup inquiry (e.g. "Radha next week checkup ఉందా?", "List follow-ups")
    if (
      (text.includes('follow-up') ||
        text.includes('followup') ||
        text.includes('follow up') ||
        text.includes('ఫాలోఅప్') ||
        text.includes('checkup') ||
        text.includes('చెకప్')) &&
      (text.includes('show') ||
        text.includes('list') ||
        text.includes('all') ||
        text.includes('get') ||
        text.includes('చూపించు') ||
        text.includes('ఉందా') ||
        text.includes('ఎప్పుడు ఉంది') ||
        text.includes('when is') ||
        text.includes('is there') ||
        text.includes('details') ||
        text.includes('వివరాలు')) &&
      !text.includes('create') &&
      !text.includes('schedule చేయాలి') &&
      !text.includes('షెడ్యూల్ చేయాలి')
    ) {
      const name = this.extractBeneficiaryName(rawText);
      return {
        intent: IntentType.RETRIEVE_FOLLOW_UPS,
        entity: EntityType.FOLLOW_UP,
        action: ActionType.RETRIEVE,
        extractedParameters: {
          rawText,
          beneficiaryName: name,
        },
        confidence: 0.9,
        missingFields: [],
        requiresConfirmation: false,
        clarificationQuestion: null,
      };
    }

    // 4. Worker Summary & Counts ("How many households", "summary", "my stats", "ఎన్ని ఉన్నాయి")
    if (
      (text.includes('how many') &&
        !text.includes('beneficiar') &&
        !text.includes('member') &&
        !text.includes('లబ్ధిదారు') &&
        !text.includes('in that') &&
        !text.includes('registered')) ||
      (text.includes('summary') && !text.includes('visit')) ||
      text.includes('counts') ||
      text.includes('stats') ||
      text.includes('ఎన్ని ఉన్నాయి') ||
      text.includes('ఎన్ని ఇళ్ళు') ||
      text.includes('రికార్డులు') ||
      text.includes('overview')
    ) {
      return {
        intent: IntentType.RETRIEVE_WORKER_SUMMARY,
        entity: EntityType.WORKER_SUMMARY,
        action: ActionType.RETRIEVE,
        extractedParameters: { rawText },
        confidence: 0.9,
        missingFields: [],
        requiresConfirmation: false,
        clarificationQuestion: null,
      };
    }

    // 5. Beneficiary Information lookup
    const extractedBenCandidate = norm.beneficiaryName || this.extractBeneficiaryName(rawText);
    const hasExplicitBenKeyword = text.includes('beneficiary') || text.includes('member') || text.includes('లబ్ధిదారు');
    const isHouseholdQuery = text.includes('household') || text.includes('house') || text.includes('ఇల్లు') || text.includes('ఇంటి') || text.includes('its beneficiaries') || text.includes('about its');

    if (
      (hasExplicitBenKeyword || (extractedBenCandidate && !isHouseholdQuery)) &&
      (text.includes('details') ||
        text.includes('info') ||
        text.includes('about') ||
        text.includes('వివరాలు') ||
        text.includes('చూపించు') ||
        text.includes('చెప్పు')) &&
      !text.includes('in that household') &&
      !text.includes('that house') &&
      !text.includes('its beneficiaries') &&
      !text.includes('about its') &&
      !text.includes('ఆ ఇంట్లో') &&
      !text.includes('ఆ ఇంటి')
    ) {
      const name = extractedBenCandidate || this.extractBeneficiaryName(rawText);
      return {
        intent: IntentType.RETRIEVE_BENEFICIARY,
        entity: EntityType.BENEFICIARY,
        action: ActionType.RETRIEVE,
        extractedParameters: {
          rawText,
          beneficiaryName: name,
        },
        confidence: 0.9,
        missingFields: name ? [] : ['beneficiaryName'],
        requiresConfirmation: false,
        clarificationQuestion: name ? null : 'Which beneficiary name are you looking for?',
      };
    }

    // 6. Household Search / Lookup
    const extractedHhCode = norm.primaryHouseholdCode || this.extractHouseholdCode(rawText);
    const isAnaphoraHh = this.isAnaphoraHousehold(text);
    const contextualHhCode =
      (isAnaphoraHh ||
        text.includes('its beneficiaries') ||
        text.includes('how many beneficiaries') ||
        text.includes('address again') ||
        text.includes('tell me the household address')) &&
      convCtx?.activeHouseholdCode
        ? convCtx.activeHouseholdCode
        : undefined;
    const hhCode = extractedHhCode || contextualHhCode;
    const benNameForHh =
      !hhCode &&
      (text.includes('household') || text.includes('house') || text.includes('ఇల్లు') || text.includes('ఇంటి'))
        ? this.extractBeneficiaryName(rawText)
        : undefined;

    const hasHouseholdContext =
      text.includes('household') ||
      text.includes('house') ||
      text.includes('ఇల్లు') ||
      text.includes('ఇంటి') ||
      text.includes('ఇంటికి') ||
      text.includes('its beneficiaries') ||
      text.includes('address') ||
      text.includes('చిరునామా') ||
      Boolean(hhCode) ||
      Boolean(benNameForHh) ||
      (norm.landmarks && norm.landmarks.length > 0);

    const hasRetrievalAction =
      text.includes('what about') ||
      text.includes('what') ||
      text.includes('search') ||
      text.includes('find') ||
      text.includes('show') ||
      text.includes('get') ||
      text.includes('tell') ||
      text.includes('details') ||
      text.includes('info') ||
      text.includes('retrieve') ||
      text.includes('how many') ||
      text.includes('చూపించు') ||
      text.includes('చెప్పు') ||
      text.includes('కావాలి') ||
      text.includes('వెతుకు') ||
      text.includes('వివరాలు') ||
      text.includes('చూడు');

    if (hasHouseholdContext && hasRetrievalAction) {
      const query = hhCode || this.extractSearchQuery(rawText);
      const isSpecificHousehold =
        Boolean(hhCode) ||
        Boolean(benNameForHh) ||
        text.includes('ఇంటి వివరాలు') ||
        text.includes('ఆ ఇంటి') ||
        text.includes('household details') ||
        text.includes('details of household') ||
        text.includes('its beneficiaries') ||
        text.includes('address again') ||
        (norm.landmarks && norm.landmarks.length > 0 && (text.includes('వివరాలు') || text.includes('details')));

      return {
        intent: isSpecificHousehold ? IntentType.RETRIEVE_HOUSEHOLD : IntentType.SEARCH_HOUSEHOLDS,
        entity: EntityType.HOUSEHOLD,
        action: isSpecificHousehold ? ActionType.RETRIEVE : ActionType.SEARCH,
        extractedParameters: {
          rawText,
          householdCode: hhCode,
          householdId: contextualHhCode ? (convCtx?.activeHouseholdId || undefined) : undefined,
          householdCandidates: norm.householdCandidates,
          landmark: norm.landmarks ? norm.landmarks[0] : undefined,
          landmarks: norm.landmarks,
          beneficiaryName: benNameForHh,
          searchQuery: query,
        },
        confidence: 0.92,
        missingFields: [],
        requiresConfirmation: false,
        clarificationQuestion: null,
      };
    }

    return null;
  }

  private extractSearchQuery(text: string): string | undefined {
    const match = text.match(/(?:search|find|for|look up)\s+["']?([^"'\n]+?)["']?$/i);
    if (match) return match[1].trim();
    return text.trim();
  }
}
