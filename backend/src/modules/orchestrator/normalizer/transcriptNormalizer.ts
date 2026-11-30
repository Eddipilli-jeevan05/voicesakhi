/**
 * Transcript Normalizer for VoiceSakhi
 * 
 * Handles Telugu script, English, and mixed Telugu-English domain phrases.
 * Normalizes spoken household identifiers, landmarks, dates, beneficiary names, and fillers.
 */

export interface NormalizedTranscriptResult {
  rawTranscript: string;
  normalizedText: string;
  householdCandidates: string[];
  primaryHouseholdCode?: string;
  landmarks: string[];
  beneficiaryName?: string;
  visitDate?: string;
  followUpDate?: string;
  visitSummary?: string;
  isCreateVisit: boolean;
  isCreateFollowUp: boolean;
}

// Spoken English and Telugu digit mappings
const SPOKEN_DIGITS: Record<string, string> = {
  zero: '0',
  oh: '0',
  one: '1',
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
  సున్నా: '0',
  ఒకటి: '1',
  రెండు: '2',
  మూడు: '3',
  నాలుగు: '4',
  ఐదు: '5',
  ఆరు: '6',
  ఏడు: '7',
  ఎనిమిది: '8',
  తొమ్మిది: '9',
};

// English and Telugu month name mappings
const MONTH_NAMES: Record<string, number> = {
  january: 1,
  jan: 1,
  జనవరి: 1,
  february: 2,
  feb: 2,
  ఫిబ్రవరి: 2,
  march: 3,
  mar: 3,
  మార్చి: 3,
  april: 4,
  apr: 4,
  ఏప్రిల్: 4,
  may: 5,
  మే: 5,
  june: 6,
  jun: 6,
  జూన్: 6,
  july: 7,
  jul: 7,
  జూలై: 7,
  august: 8,
  aug: 8,
  ఆగస్టు: 8,
  september: 9,
  sep: 9,
  సెప్టెంబర్: 9,
  october: 10,
  oct: 10,
  అక్టోబర్: 10,
  november: 11,
  nov: 11,
  నవంబర్: 11,
  december: 12,
  dec: 12,
  డిసెంబర్: 12,
  డిసెంబరు: 12,
};

export class TranscriptNormalizer {
  /**
   * Main entry point: normalizes text and extracts key candidates without truncation.
   */
  public static normalize(rawText: string, referenceDate: Date = new Date()): NormalizedTranscriptResult {
    const rawTranscript = (rawText || '').trim();

    // 1. Clean punctuation & unnecessary conversational filler words
    const cleaned = this.cleanFillers(rawTranscript);

    // 2. Extract household code candidates
    const householdCandidates = this.extractHouseholdCandidates(cleaned);
    const primaryHouseholdCode = householdCandidates[0];

    // 3. Extract landmarks / location clues
    const landmarks = this.extractLandmarks(cleaned);

    // 4. Extract beneficiary candidate
    const beneficiaryName = this.extractBeneficiary(cleaned);

    // 5. Extract dates (visit date and follow-up/next checkup date)
    const { visitDate, followUpDate } = this.extractDates(cleaned, referenceDate);

    // 6. Extract visit summary
    const visitSummary = this.extractVisitSummary(cleaned, beneficiaryName, followUpDate);

    // 7. Action intent detection
    const isCreateVisit = this.detectCreateVisit(cleaned);
    const isCreateFollowUp = this.detectCreateFollowUp(cleaned);

    return {
      rawTranscript,
      normalizedText: cleaned,
      householdCandidates,
      primaryHouseholdCode,
      landmarks,
      beneficiaryName,
      visitDate,
      followUpDate,
      visitSummary,
      isCreateVisit,
      isCreateFollowUp,
    };
  }

  /**
   * Remove filler pleasantries while preserving meaningful words.
   */
  private static cleanFillers(text: string): string {
    return text
      .replace(/\b(thank\s+you|thanks|please|dhanyavadalu|ధన్యవాదాలు)\b/gi, '')
      .replace(/[.,;:!?]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Extract complete household identifiers without truncating after the 2nd token.
   * Handles:
   * - "HH Verify 001" -> "HH-VERIFY-001"
   * - "HH-VERIFY-001" -> "HH-VERIFY-001"
   * - "HH verify zero zero one" -> "HH-VERIFY-001"
   * - "హెచ్ హెచ్ వెరిఫై 001" -> "HH-VERIFY-001"
   */
  public static extractHouseholdCandidates(text: string): string[] {
    const candidates: string[] = [];

    // Normalize Telugu script prefix హెచ్ హెచ్ to HH
    let normalized = text.replace(/(?:హెచ్\s*హెచ్|హెచ్‌హెచ్)/gi, 'HH');

    // Replace spoken digit words in the context of household identifiers
    const tokens = normalized.split(/\s+/);
    for (let i = 0; i < tokens.length; i++) {
      const lower = tokens[i].toLowerCase();
      if (SPOKEN_DIGITS[lower]) {
        tokens[i] = SPOKEN_DIGITS[lower];
      }
    }
    normalized = tokens.join(' ');

    // Match multi-token household identifier starting with HH or HH- or HH_
    // Captures all alphanumeric tokens following HH until a boundary or stopword
    const multiTokenMatch = normalized.match(
      /\b(HH)[-\s_]+([A-Za-z0-9]+)(?:[-\s_]+([A-Za-z0-9]+))?(?:[-\s_]+([A-Za-z0-9]+))?\b/i
    );

    if (multiTokenMatch) {
      const parts = [
        multiTokenMatch[1],
        multiTokenMatch[2],
        multiTokenMatch[3],
        multiTokenMatch[4],
      ].filter((p): p is string => Boolean(p && p.trim().length > 0));

      // Filter out words that are clearly landmarks, postpositions, or sentence transition words
      const stopWords = new Set([
        'water',
        'tank',
        'near',
        'daggara',
        'opposite',
        'school',
        'temple',
        'house',
        'inti',
        'intiki',
        'ante',
        'ane',
        'lo',
        'today',
        'yesterday',
        'tomorrow',
        'and',
        'for',
        'with',
        'in',
        'at',
        'to',
        'the',
        'a',
        'an',
        'was',
        'is',
        'are',
        'were',
        'summary',
        'title',
        'checkup',
        'visit',
        'visited',
        'consulted',
        'met',
        'saw',
        'called',
        'details',
        'about',
        'next',
        'routine',
        'general',
      ]);

      const validParts: string[] = [];
      for (const part of parts) {
        if (validParts.length > 1 && stopWords.has(part.toLowerCase())) {
          break;
        }
        validParts.push(part.toUpperCase());
      }

      if (validParts.length >= 2) {
        // e.g. ["HH", "VERIFY", "001"] -> "HH-VERIFY-001"
        const combinedHyphen = validParts.join('-');
        candidates.push(combinedHyphen);

        // Also add candidate without middle hyphens if applicable, e.g., "HH-01"
        if (validParts.length === 2) {
          candidates.push(validParts.join(''));
        }
      }
    }

    // Direct hyphenated match (e.g. HH-01, HH-VERIFY-001)
    const directHyphen = normalized.match(/\b(HH-[A-Za-z0-9-]+)\b/i);
    if (directHyphen) {
      const formatted = directHyphen[1].toUpperCase();
      if (!candidates.includes(formatted)) {
        candidates.unshift(formatted);
      }
    }

    return candidates;
  }

  /**
   * Extract landmarks / address clues in Telugu and English.
   * e.g. "water tank దగ్గర", "near community water tank", "school opposite", "గుడి పక్కన"
   */
  public static extractLandmarks(text: string): string[] {
    const landmarks: string[] = [];

    // 1. Telugu postpositions: <Landmark> దగ్గర / పక్కన / ఎదురుగా / వద్ద / లో
    const teluguLandmarkRegex = /([A-Za-z0-9\s]+?)\s+(?:దగ్గర|పక్కన|ఎదురుగా|వద్ద|లో)\s+(?:ఉన్న|ఇంటికి|ఇల్లు)?/gi;
    let match: RegExpExecArray | null;
    while ((match = teluguLandmarkRegex.exec(text)) !== null) {
      let rawLandmark = match[1].trim();
      // Clean leading HH code or leftover digits (like 001) from household code
      rawLandmark = rawLandmark.replace(/\bHH[-\s]?[A-Za-z0-9-]+\b/gi, '').trim();
      rawLandmark = rawLandmark.replace(/^\d+\s+/, '').trim();
      if (rawLandmark.length >= 3 && !rawLandmark.toLowerCase().includes('beneficiary')) {
        landmarks.push(rawLandmark);
      }
    }

    // 2. English prepositional phrases: near <Landmark>, opposite <Landmark>, at <Landmark>
    const englishLandmarkRegex = /(?:near|opposite|next to|behind|beside|at)\s+([A-Za-z0-9\s]+?)(?:\s+(?:house|home|street|road|lane|\.|$)|,|$)/gi;
    while ((match = englishLandmarkRegex.exec(text)) !== null) {
      const candidate = match[1].trim();
      if (candidate.length >= 3 && !candidate.toLowerCase().startsWith('hh-')) {
        landmarks.push(candidate);
      }
    }

    // 3. Known domain landmark keywords
    const commonLandmarks = ['water tank', 'community hall', 'panchayat', 'school', 'temple', 'hospital', 'anganwadi'];
    const lower = text.toLowerCase();
    for (const cl of commonLandmarks) {
      if (lower.includes(cl) && !landmarks.some((l) => l.toLowerCase().includes(cl))) {
        landmarks.push(cl);
      }
    }

    return Array.from(new Set(landmarks));
  }

  /**
   * Extract beneficiary name from Telugu or English structures.
   * Handles:
   * - "Radha అనే beneficiary"
   * - "అక్కడ Radha అనే beneficiary ని visit చేశాను"
   * - "beneficiary Radha"
   * - "Radha garu" / "Radha gari"
   */
  public static extractBeneficiary(text: string): string | undefined {
    // 1. Explicit pattern: beneficiary <Name> or for beneficiary <Name>
    const explicitBenMatch = text.match(/\b(?:for\s+)?(?:beneficiary|patient|member)\s+(?:named\s+|called\s+|is\s+)?([A-Z][a-z0-9-]+(?:\s+[A-Z][a-z0-9-]+)?)/i);
    if (explicitBenMatch) {
      const candidate = explicitBenMatch[1].trim();
      const lower = candidate.toLowerCase();
      if (!lower.startsWith('hh-') && !lower.startsWith('household') && !['today', 'visit', 'routine', 'general', 'checkup'].includes(lower)) {
        return candidate;
      }
    }

    // 2. Telugu: <Name> అనే beneficiary / లబ్ధిదారు / ని కలిశాను / ని visit చేశాను
    const teluguMatch = text.match(/\b([A-Z][a-z0-9-]+)\s+(?:అనే|అను|గారి|గారు)\s+(?:beneficiary|లబ్ధిదారు|మనిషి)/i);
    if (teluguMatch) {
      return teluguMatch[1].trim();
    }

    const teluguVisitMatch = text.match(/\b([A-Z][a-z0-9-]+)\s+(?:ని|ను)\s+(?:కలిశాను|visit\s+చేశాను|చూశాను)/i);
    if (teluguVisitMatch) {
      const candidate = teluguVisitMatch[1].trim();
      if (!candidate.toLowerCase().startsWith('hh-')) {
        return candidate;
      }
    }

    // 2b. Telugu dative: <Name> కి / కు (for/to <Name>)
    const teluguDativeMatch = text.match(/\b([A-Z][a-z0-9-]+)\s*(?:కి|కు)(?:\s+|$|,)/i);
    if (teluguDativeMatch) {
      const candidate = teluguDativeMatch[1].trim();
      if (!candidate.toLowerCase().startsWith('hh-') && !['today', 'visit', 'general', 'household', 'the', 'this', 'that'].includes(candidate.toLowerCase())) {
        return candidate;
      }
    }

    // 3. English: <Name> was present / was consulted / was there
    const wasPresentMatch = text.match(/\b([A-Z][a-z0-9-]+)\s+(?:was\s+present|was\s+there|was\s+consulted|was\s+checked|was\s+visited)\b/i);
    if (wasPresentMatch) {
      const candidate = wasPresentMatch[1].trim();
      if (!candidate.toLowerCase().startsWith('hh-') && !['today', 'yesterday', 'the', 'this', 'she', 'he'].includes(candidate.toLowerCase())) {
        return candidate;
      }
    }

    // 4. English: consulted <Name> / met <Name> / with <Name>
    const consultedMatch = text.match(/\b(?:consulted|met|checked|with)\s+([A-Z][a-z0-9-]+)\b/i);
    if (consultedMatch) {
      const candidate = consultedMatch[1].trim();
      const lower = candidate.toLowerCase();
      if (!lower.startsWith('hh-') && !['household', 'today', 'routine', 'general', 'high', 'regular', 'prenatal', 'postnatal'].includes(lower)) {
        return candidate;
      }
    }

    // 5. Name followed by honorific: Radha garu / Radha gari
    const honorificMatch = text.match(/\b([A-Z][a-z0-9-]+)\s+(?:garu|gari|గారు|గారి)\b/i);
    if (honorificMatch) {
      return honorificMatch[1].trim();
    }

    // 6. "visited <Name>" (make sure it's not a household code or common visit noun)
    const visitedMatch = text.match(/\b(?:visit(?:ed)?|చూశాను|వెళ్లాను)\s+([A-Z][a-z0-9-]+)\b/i);
    if (visitedMatch) {
      const candidate = visitedMatch[1].trim();
      const lower = candidate.toLowerCase();
      if (
        !lower.startsWith('hh-') &&
        !['household', 'home', 'the', 'a', 'an', 'history', 'records', 'record', 'details', 'info', 'information', 'checkup', 'notes', 'summary'].includes(lower)
      ) {
        return candidate;
      }
    }

    return undefined;
  }

  /**
   * Extract visit date and upcoming follow-up / checkup date.
   * Handles:
   * - "ఇవాళ" / "today" -> visitDate
   * - "December 2" / "December 2న" / "డిసెంబర్ 2" -> 2026-12-02
   * - "next week", "tomorrow", ISO dates
   */
  public static extractDates(
    text: string,
    referenceDate: Date = new Date()
  ): { visitDate?: string; followUpDate?: string } {
    const lower = text.toLowerCase();
    let visitDate: string | undefined;
    let followUpDate: string | undefined;

    // Check visit date (today / ఇవాళ / నిన్న / yesterday)
    if (lower.includes('ఇవాళ') || lower.includes('ఈరోజు') || lower.includes('today')) {
      visitDate = referenceDate.toISOString();
    } else if (lower.includes('నిన్న') || lower.includes('yesterday')) {
      const d = new Date(referenceDate.getTime() - 24 * 60 * 60 * 1000);
      visitDate = d.toISOString();
    }

    // Extract month + day expressions: "December 2", "December 2న", "డిసెంబర్ 2", "Dec 2nd"
    // Regex matches English or Telugu month name followed by 1 or 2 digits and optional Telugu suffix 'న'
    const monthRegex = /\b(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec|జనవరి|ఫిబ్రవరి|మార్చి|ఏప్రిల్|మే|జూన్|జూలై|ఆగస్టు|సెప్టెంబర్|అక్టోబర్|నవంబర్|డిసెంబర్|డిసెంబరు)\s+(\d{1,2})(?:st|nd|rd|th|న|వ)?\b/gi;
    let mMatch: RegExpExecArray | null;

    while ((mMatch = monthRegex.exec(text)) !== null) {
      const monthStr = mMatch[1].toLowerCase();
      const dayNum = parseInt(mMatch[2], 10);
      const monthNum = MONTH_NAMES[monthStr];

      if (monthNum && dayNum >= 1 && dayNum <= 31) {
        const year = referenceDate.getFullYear();
        // Construct ISO date string YYYY-MM-DD
        const monthPadded = monthNum < 10 ? `0${monthNum}` : `${monthNum}`;
        const dayPadded = dayNum < 10 ? `0${dayNum}` : `${dayNum}`;
        const dateIso = `${year}-${monthPadded}-${dayPadded}T09:00:00.000Z`;

        // If context indicates follow-up or checkup (e.g. "next checkup December 2")
        const matchedIndex = mMatch.index;
        const prefix = text.slice(Math.max(0, matchedIndex - 40), matchedIndex).toLowerCase();
        if (
          prefix.includes('next') ||
          prefix.includes('checkup') ||
          prefix.includes('follow') ||
          prefix.includes('తర్వాత') ||
          prefix.includes('మళ్లీ') ||
          prefix.includes('మరియు')
        ) {
          followUpDate = dateIso;
        } else if (!visitDate) {
          visitDate = dateIso;
        } else {
          followUpDate = dateIso;
        }
      }
    }

    // Relative dates for follow-up
    if (!followUpDate) {
      if (lower.includes('tomorrow') || lower.includes('రేపు')) {
        const d = new Date(referenceDate.getTime() + 24 * 60 * 60 * 1000);
        followUpDate = d.toISOString();
      } else if (lower.includes('next week') || lower.includes('వచ్చే వారం')) {
        const d = new Date(referenceDate.getTime() + 7 * 24 * 60 * 60 * 1000);
        followUpDate = d.toISOString();
      }
    }

    // Fallback visit date to reference date if not explicitly specified
    if (!visitDate) {
      visitDate = referenceDate.toISOString();
    }

    return { visitDate, followUpDate };
  }

  /**
   * Extract meaningful visit summary from English or Telugu phrases.
   */
  public static extractVisitSummary(
    text: string,
    beneficiaryName?: string,
    followUpDate?: string
  ): string {
    const lower = text.toLowerCase();

    // Check specific clinical visit types
    if (lower.includes('anc') || lower.includes('గర్భిణీ') || lower.includes('pregnancy')) {
      return beneficiaryName
        ? `ANC health checkup for ${beneficiaryName}`
        : 'Antenatal care (ANC) checkup';
    }
    if (lower.includes('pnc') || lower.includes('బాలింత')) {
      return beneficiaryName
        ? `PNC health checkup for ${beneficiaryName}`
        : 'Postnatal care (PNC) checkup';
    }
    if (lower.includes('immunization') || lower.includes('vaccination') || lower.includes('టీకా')) {
      return beneficiaryName
        ? `Immunization tracking for ${beneficiaryName}`
        : 'Immunization tracking visit';
    }
    if (lower.includes('blood pressure') || lower.includes('bp')) {
      return beneficiaryName ? `BP checkup for ${beneficiaryName}` : 'Blood pressure checkup';
    }
    if (lower.includes('sugar') || lower.includes('diabetes')) {
      return beneficiaryName ? `Blood glucose checkup for ${beneficiaryName}` : 'Diabetes screening';
    }

    // Check for explicit household or health condition phrases:
    // e.g. "Household condition normal గా ఉంది", "Household condition normal", "condition is normal"
    const conditionMatch = text.match(
      /(?:household\s+condition|health\s+condition|general\s+condition|condition)\s+([a-zA-Z0-9\s-]+?)(?:\s*(?:-\s*)?(?:గా\s+ఉంది|గా\s+ఉన్నాయి|is\s+normal|is\s+good|is|was|\.|\n|$)|$)/i
    );
    if (conditionMatch) {
      const conditionWord = conditionMatch[1].trim();
      if (conditionWord && !['save', 'ఈ', 'visit', 'the'].includes(conditionWord.toLowerCase())) {
        return `Household condition ${conditionWord}`;
      }
      return 'Household condition normal';
    }

    // Construct grounded narrative summary if beneficiary and action are present
    if (beneficiaryName) {
      let summary = `Home visit and health checkup for ${beneficiaryName}`;
      if (followUpDate) {
        summary += ' with follow-up scheduled';
      }
      return summary;
    }

    // Fallback description
    return 'Household health checkup visit';
  }

  private static detectCreateVisit(text: string): boolean {
    const lower = text.toLowerCase();

    // 1. Explicit save/record command overrides incidental context
    const hasExplicitSave =
      lower.includes('save this visit') ||
      lower.includes('save visit') ||
      lower.includes('record this visit') ||
      lower.includes('log this visit') ||
      lower.includes('log visit') ||
      lower.includes('log a visit') ||
      lower.includes('create visit') ||
      lower.includes('save చేయండి') ||
      lower.includes('సేవ్ చేయండి') ||
      lower.includes('విజిట్ నమోదు') ||
      lower.includes('నమోదు చేయ్') ||
      lower.includes('నమోదు చేయి') ||
      lower.includes('నమోదు చెయ్యి') ||
      lower.includes('సేవ్ చేయ్') ||
      lower.includes('సేవ్ చేయి') ||
      lower.includes('సేవ్ చెయ్యి') ||
      lower.includes('సేవ్ చెయ్యాలి') ||
      lower.includes('సేవ్ చేయాలి') ||
      lower.includes('visit save') ||
      lower.includes('save visit') ||
      lower.includes('విజిట్ సేవ్');

    // 2. Comprehensive check for retrieval requests
    const isRetrieval =
      lower.includes('previous') ||
      lower.includes('past') ||
      lower.includes('history') ||
      lower.includes('show me details') ||
      lower.includes('details show me') ||
      lower.includes('show me') ||
      lower.includes('show') ||
      lower.includes('list') ||
      lower.includes('get') ||
      lower.includes('find') ||
      lower.includes('search') ||
      lower.includes('tell me') ||
      lower.includes('what are') ||
      lower.includes('retrieve') ||
      lower.includes('details') ||
      lower.includes('వివరాలు') ||
      lower.includes('చూపించు') ||
      lower.includes('చెప్పు') ||
      lower.includes('కావాలి') ||
      lower.includes('వెతుకు') ||
      lower.includes('ఎన్ని ఉన్నాయి') ||
      lower.includes('ఎప్పుడు ఉంది') ||
      lower.includes('ఉందా') ||
      lower.includes('పెండింగ్') ||
      lower.includes('మునుపటి') ||
      lower.includes('చరిత్ర');

    // If there is an explicit retrieval request and no explicit save command, this is NOT a create visit
    if (isRetrieval && !hasExplicitSave) {
      return false;
    }

    if (hasExplicitSave) {
      return true;
    }

    const hasVisitWord = lower.includes('visit') || lower.includes('visited') || lower.includes('వెళ్లాను') || lower.includes('విజిట్');
    const hasTarget =
      lower.includes('household') ||
      lower.includes('beneficiary') ||
      /\bhh[-\s]?[a-z0-9]/i.test(lower) ||
      lower.includes('ఇంటి') ||
      lower.includes('ఇల్లు');

    return (
      lower.includes('వెళ్లాను') ||
      lower.includes('విజిట్ చేశాను') ||
      lower.includes('visit చేశాను') ||
      lower.includes('visit chesanu') ||
      lower.includes('visited household') ||
      (hasVisitWord && hasTarget)
    );
  }

  private static detectCreateFollowUp(text: string): boolean {
    const lower = text.toLowerCase();

    // Check if it's a question / query about follow-ups (e.g., "Radha next week checkup ఉందా?")
    const isRetrievalQuery =
      lower.includes('ఉందా') ||
      lower.includes('ఎప్పుడు ఉంది') ||
      lower.includes('ఉన్నాయా') ||
      lower.includes('when is') ||
      lower.includes('is there') ||
      lower.includes('any follow') ||
      lower.includes('list follow') ||
      lower.includes('show follow') ||
      lower.includes('details') ||
      lower.includes('వివరాలు') ||
      lower.includes('పెండింగ్లో ఉన్నాయా');

    if (isRetrievalQuery) {
      return false;
    }

    return (
      (lower.includes('create follow') ||
        lower.includes('schedule follow') ||
        lower.includes('schedule చేయాలి') ||
        lower.includes('షెడ్యూల్ చేయాలి') ||
        lower.includes('షెడ్యూల్ చెయ్యి') ||
        lower.includes('remind me') ||
        lower.includes('ఫాలోఅప్ రాయ్') ||
        lower.includes('ఫాలో అప్ షెడ్యూల్') ||
        lower.includes('ఫాలోఅప్ పెట్టు') ||
        lower.includes('ఫాలో అప్ పెట్టు') ||
        lower.includes('follow-up పెట్టు') ||
        lower.includes('follow up పెట్టు') ||
        (lower.includes('పెట్టు') && (lower.includes('follow') || lower.includes('ఫాలో')))) &&
      !lower.includes('complete') &&
      !lower.includes('పూర్తయింది')
    );
  }
}
