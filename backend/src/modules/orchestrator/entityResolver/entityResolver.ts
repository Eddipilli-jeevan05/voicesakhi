import { prisma } from '../../../config/db';
import { AuthenticatedWorker } from '../../../types/express';
import { ExtractedParameters } from '../orchestrator.types';
import { ActiveConversationContext } from '../conversation/conversation.types';

export interface ResolvedHouseholdResult {
  resolved: boolean;
  household: any | null;
  matchStage?: 'exact_code' | 'candidate_code' | 'token_normalized' | 'address_match' | 'landmark_match' | 'contextual_recall';
  isAmbiguous?: boolean;
  ambiguousCandidates?: any[];
  clarificationMessage?: string;
  errorMessage?: string;
}

export interface ResolvedBeneficiaryResult {
  resolved: boolean;
  beneficiary: any | null;
  isAmbiguous?: boolean;
  ambiguousCandidates?: any[];
}

export class EntityResolver {
  public static isAnaphora(text?: string): boolean {
    if (!text) return false;
    const lower = text.toLowerCase();
    return (
      lower.includes('ఆ ఇంటికి') ||
      lower.includes('ఆ ఇంట్లో') ||
      lower.includes('ఆ ఇల్లు') ||
      lower.includes('ఆ ఇంటి') ||
      lower.includes('అదే ఇంటికి') ||
      lower.includes('అదే ఇంట్లో') ||
      lower.includes('అదే ఇల్లు') ||
      lower.includes('that house') ||
      lower.includes('that household') ||
      lower.includes('this house') ||
      lower.includes('this household') ||
      lower.includes('same house') ||
      lower.includes('same household') ||
      lower.includes('to that house') ||
      lower.includes('for that house')
    );
  }

  public static isAnaphoraBeneficiary(text?: string): boolean {
    if (!text) return false;
    const lower = text.toLowerCase();
    return (
      lower.includes('ఆమెకు') ||
      lower.includes('ఆమెకి') ||
      lower.includes('ఆమె') ||
      lower.includes('అతనికి') ||
      lower.includes('అతడికి') ||
      lower.includes('for her') ||
      lower.includes('to her') ||
      lower.includes('for him') ||
      lower.includes('to him')
    );
  }

  /**
   * Resolves a household against actual database records within worker's assigned village.
   * Priority:
   * 1. Exact normalized household code
   * 2. Candidate identifier token matching
   * 3. Full token normalization match
   * 4. Contextual recall from active conversation session
   * 5. Unique address / alias match
   * 6. Unique landmark match
   */
  public static async resolveHousehold(
    worker: AuthenticatedWorker,
    params: ExtractedParameters,
    conversationContext?: ActiveConversationContext
  ): Promise<ResolvedHouseholdResult> {
    const villageId = worker.villageId;

    // Direct ID lookup if already provided (strictly scoped to worker village)
    if (params.householdId) {
      const hh = await prisma.household.findFirst({
        where: { id: params.householdId, villageId },
        include: { beneficiaries: true },
      });
      if (hh) {
        return { resolved: true, household: hh, matchStage: 'exact_code' };
      }
      return {
        resolved: false,
        household: null,
        errorMessage: `Household with ID '${params.householdId}' does not exist in your village.`,
      };
    }

    // ─── 1. Exact Normalized Household Code Match ───
    if (params.householdCode) {
      const code = params.householdCode.trim();
      const hh = await prisma.household.findFirst({
        where: {
          villageId,
          householdCode: { equals: code, mode: 'insensitive' },
        },
        include: { beneficiaries: true },
      });
      if (hh) {
        return { resolved: true, household: hh, matchStage: 'exact_code' };
      }
    }

    // ─── 2. Multi-Candidate Code Matching (from normalizer) ───
    const candidates = Array.isArray(params.householdCandidates)
      ? params.householdCandidates
      : [];

    for (const cand of candidates) {
      const hh = await prisma.household.findFirst({
        where: {
          villageId,
          householdCode: { equals: cand, mode: 'insensitive' },
        },
        include: { beneficiaries: true },
      });
      if (hh) {
        return { resolved: true, household: hh, matchStage: 'candidate_code' };
      }
    }

    // ─── 3. Full Token Normalization Match ───
    // e.g. "HHVERIFY001" matches "HH-VERIFY-001" or "HH_VERIFY_001"
    const targetCodes = [params.householdCode, ...candidates].filter(Boolean) as string[];
    if (targetCodes.length > 0) {
      const villageHouseholds = await prisma.household.findMany({
        where: { villageId },
        include: { beneficiaries: true },
      });

      for (const target of targetCodes) {
        const cleanTarget = target.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
        if (cleanTarget.length >= 3) {
          const matched = villageHouseholds.filter((vh) => {
            const cleanDb = (vh.householdCode || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
            return cleanDb === cleanTarget;
          });

          if (matched.length === 1) {
            return { resolved: true, household: matched[0], matchStage: 'token_normalized' };
          }

          if (matched.length > 1) {
            const candidateNames = matched.map((h) => h.householdCode).join(', ');
            return {
              resolved: false,
              household: null,
              isAmbiguous: true,
              ambiguousCandidates: matched,
              clarificationMessage: `Multiple households found matching '${target}' (${candidateNames}). Which household code did you visit?`,
            };
          }
        }
      }
    }

    // ─── 3B. Contextual Recall from Active Conversation Session ───
    const isAnaphora =
      this.isAnaphora(params.householdCode) ||
      (params.rawText && this.isAnaphora(params.rawText)) ||
      (!params.householdCode && !params.landmark && !params.address);

    if (conversationContext?.activeHouseholdId && isAnaphora) {
      const activeHh = await prisma.household.findFirst({
        where: { id: conversationContext.activeHouseholdId, villageId },
        include: { beneficiaries: true },
      });
      if (activeHh) {
        return {
          resolved: true,
          household: activeHh,
          matchStage: 'contextual_recall',
        };
      }
    }

    // ─── 4. Landmark & Address Matching (prioritized when an explicit location/landmark is mentioned) ───
    const landmarkList: string[] = [];
    if (params.landmark && typeof params.landmark === 'string') {
      landmarkList.push(params.landmark);
    }
    if (Array.isArray(params.landmarks)) {
      for (const l of params.landmarks) {
        if (typeof l === 'string' && !landmarkList.includes(l)) {
          landmarkList.push(l);
        }
      }
    }
    if (params.address && typeof params.address === 'string' && !landmarkList.includes(params.address)) {
      landmarkList.push(params.address);
    }

    for (const lm of landmarkList) {
      const trimmed = lm.trim();
      if (trimmed.length < 3) continue;

      const matchingHouseholds = await prisma.household.findMany({
        where: {
          villageId,
          address: { contains: trimmed, mode: 'insensitive' },
        },
        include: { beneficiaries: true },
      });

      if (matchingHouseholds.length === 1) {
        return {
          resolved: true,
          household: matchingHouseholds[0],
          matchStage: 'landmark_match',
        };
      }

      if (matchingHouseholds.length > 1) {
        const candidateNames = matchingHouseholds
          .map((h) => h.householdCode || h.address || 'Unknown')
          .join(', ');
        return {
          resolved: false,
          household: null,
          isAmbiguous: true,
          ambiguousCandidates: matchingHouseholds,
          clarificationMessage: `Multiple households found near '${trimmed}' (${candidateNames}). Which household code did you visit?`,
        };
      }
    }

    // Contextual Recall by Beneficiary in Active Household
    if (params.beneficiaryName && conversationContext?.activeHouseholdId) {
      const activeHh = await prisma.household.findFirst({
        where: { id: conversationContext.activeHouseholdId, villageId },
        include: { beneficiaries: true },
      });
      if (activeHh) {
        const benRes = this.resolveBeneficiary(activeHh, params.beneficiaryName, conversationContext);
        if (benRes.resolved) {
          return {
            resolved: true,
            household: activeHh,
            matchStage: 'contextual_recall',
          };
        }
      }
    }

    // ─── 4B. Beneficiary Name Grounding (if householdCode is missing) ───
    if (!params.householdCode && params.beneficiaryName) {
      const matchingBeneficiaries = await prisma.beneficiary.findMany({
        where: {
          fullName: { contains: params.beneficiaryName.trim(), mode: 'insensitive' },
          household: { villageId },
        },
        include: { household: { include: { beneficiaries: true } } },
      });

      if (matchingBeneficiaries.length === 1) {
        return {
          resolved: true,
          household: matchingBeneficiaries[0].household,
          matchStage: 'address_match',
        };
      }

      if (matchingBeneficiaries.length > 1) {
        const candidateHhs = matchingBeneficiaries.map((b) => b.household.householdCode).join(', ');
        return {
          resolved: false,
          household: null,
          isAmbiguous: true,
          ambiguousCandidates: matchingBeneficiaries.map((b) => b.household),
          clarificationMessage: `Multiple households found for beneficiary '${params.beneficiaryName}' (${candidateHhs}). Which household code did you mean?`,
        };
      }
    }

    // ─── 5. Resolution Failed ───
    const triedIdentifier = params.householdCode || params.landmark || 'unknown';
    return {
      resolved: false,
      household: null,
      errorMessage: `Could not identify household '${triedIdentifier}' in your village. Please verify the household code or landmark.`,
      clarificationMessage: 'Which household did you visit? Please specify the household code or location.',
    };
  }

  /**
   * Resolves a beneficiary within a specific verified household.
   */
  public static resolveBeneficiary(
    household: any,
    beneficiaryName?: string,
    conversationContext?: ActiveConversationContext
  ): ResolvedBeneficiaryResult {
    // If beneficiaryName is an anaphora or missing, fallback to activeBeneficiaryId in conversationContext
    if (
      (!beneficiaryName || this.isAnaphoraBeneficiary(beneficiaryName)) &&
      conversationContext?.activeBeneficiaryId &&
      household?.beneficiaries
    ) {
      const activeBen = (household.beneficiaries as any[]).find(
        (b) => b.id === conversationContext.activeBeneficiaryId
      );
      if (activeBen) {
        return { resolved: true, beneficiary: activeBen };
      }
    }

    if (!beneficiaryName || !household || !household.beneficiaries || household.beneficiaries.length === 0) {
      return { resolved: false, beneficiary: null };
    }

    const cleanName = beneficiaryName.trim().toLowerCase();
    const beneficiaries = household.beneficiaries as Array<{ id: string; fullName: string }>;

    // Exact match
    const exact = beneficiaries.filter((b) => b.fullName.toLowerCase() === cleanName);
    if (exact.length === 1) {
      return { resolved: true, beneficiary: exact[0] };
    }

    // Substring match
    const matches = beneficiaries.filter((b) =>
      b.fullName.toLowerCase().includes(cleanName) || cleanName.includes(b.fullName.toLowerCase())
    );

    if (matches.length === 1) {
      return { resolved: true, beneficiary: matches[0] };
    }

    if (matches.length > 1) {
      return {
        resolved: false,
        beneficiary: null,
        isAmbiguous: true,
        ambiguousCandidates: matches,
      };
    }

    return { resolved: false, beneficiary: null };
  }
}
