import { prisma } from '../../config/db';
import { AuthenticatedWorker } from '../../types/express';
import {
  IntentType,
  StructuredIntent,
  ExecutionStatus,
  ExtractedParameters,
  ActionType,
} from './orchestrator.types';
import {
  createHouseholdSchema,
  updateHouseholdSchema,
  createBeneficiarySchema,
} from '../households/households.schema';
import { createVisitBodySchema } from '../visits/visits.schema';
import {
  createFollowUpBodySchema,
  updateFollowUpBodySchema,
} from '../follow-ups/follow-ups.schema';
import { EntityResolver } from './entityResolver/entityResolver';
import { ActiveConversationContext } from './conversation/conversation.types';

export interface DispatchResult<T = unknown> {
  status: ExecutionStatus;
  data: T | null;
  customMessage?: string;
  missingFields?: string[];
  clarificationQuestion?: string | null;
  resolvedHouseholdId?: string | null;
  resolvedBeneficiaryId?: string | null;
}

/**
 * Domain Dispatcher for VoiceSakhi Orchestrator.
 * 
 * Routes validated intents to approved domain queries and mutations.
 * Strictly guarantees multi-tenant isolation by enforcing worker.id and worker.villageId.
 * Strictly implements the explicit worker confirmation policy for all state changes.
 */
export class DomainDispatcher {
  public static async dispatch(params: {
    intent: StructuredIntent;
    worker: AuthenticatedWorker;
    confirmed: boolean;
    overrideParameters?: ExtractedParameters;
    language?: string;
    conversationContext?: ActiveConversationContext;
  }): Promise<DispatchResult> {
    const { intent, worker, confirmed, overrideParameters, language, conversationContext } = params;
    const mergedParams: ExtractedParameters = {
      ...intent.extractedParameters,
      ...(overrideParameters || {}),
    };

    // ─── STRICT WRITE SAFETY GUARD (PHASE 3) ───
    const isRetrievalIntent =
      intent.action === ActionType.RETRIEVE ||
      intent.action === ActionType.SEARCH ||
      intent.intent.startsWith('RETRIEVE_') ||
      intent.intent === IntentType.SEARCH_HOUSEHOLDS;

    // Safety Rule 1: Retrieval intents must NEVER invoke mutation operations
    if (isRetrievalIntent) {
      if (
        intent.action === ActionType.CREATE ||
        intent.action === ActionType.UPDATE ||
        intent.action === ActionType.COMPLETE
      ) {
        throw new Error(
          `Write Safety Violation: Retrieval intent '${intent.intent}' was configured with a mutating action '${intent.action}'.`
        );
      }
    }

    switch (intent.intent) {
      // ─── 1. RETRIEVE OPERATIONS (No confirmation required) ───

      case IntentType.RETRIEVE_VISIT_HISTORY:
        return this.handleRetrieveVisitHistory(worker, mergedParams, conversationContext);

      case IntentType.SEARCH_HOUSEHOLDS:
        return this.handleSearchHouseholds(worker, mergedParams);

      case IntentType.RETRIEVE_HOUSEHOLD:
        return this.handleRetrieveHousehold(worker, mergedParams, conversationContext);

      case IntentType.RETRIEVE_BENEFICIARY:
        return this.handleRetrieveBeneficiary(worker, mergedParams, conversationContext);

      case IntentType.RETRIEVE_PENDING_FOLLOW_UPS:
        return this.handleRetrievePendingFollowUps(worker, mergedParams);

      case IntentType.RETRIEVE_FOLLOW_UPS:
        return this.handleRetrieveFollowUps(worker, mergedParams);

      case IntentType.RETRIEVE_WORKER_SUMMARY:
        return this.handleRetrieveWorkerSummary(worker);

      // ─── 2. CREATE OPERATIONS (Requires confirmation) ───

      case IntentType.CREATE_VISIT:
        return this.handleCreateVisit(worker, mergedParams, confirmed, language, conversationContext);

      case IntentType.CREATE_FOLLOW_UP:
        return this.handleCreateFollowUp(worker, mergedParams, confirmed, conversationContext);

      case IntentType.CREATE_HOUSEHOLD:
        return this.handleCreateHousehold(worker, mergedParams, confirmed);

      case IntentType.REGISTER_BENEFICIARY:
        return this.handleRegisterBeneficiary(worker, mergedParams, confirmed, conversationContext);

      // ─── 3. UPDATE OPERATIONS (Requires confirmation) ───

      case IntentType.UPDATE_HOUSEHOLD:
        return this.handleUpdateHousehold(worker, mergedParams, confirmed, conversationContext);

      case IntentType.UPDATE_VISIT:
        return this.handleUpdateVisit(worker, mergedParams, confirmed, conversationContext);

      case IntentType.UPDATE_FOLLOW_UP:
        return this.handleUpdateFollowUp(worker, mergedParams, confirmed);

      case IntentType.COMPLETE_FOLLOW_UP:
        return this.handleCompleteFollowUp(worker, mergedParams, confirmed);

      // ─── 4. CLARIFY, GENERAL, UNSUPPORTED ───

      case IntentType.CLARIFY:
        return {
          status: ExecutionStatus.CLARIFICATION_NEEDED,
          data: null,
          clarificationQuestion: intent.clarificationQuestion,
        };

      case IntentType.GENERAL_RESPONSE:
        return {
          status: ExecutionStatus.SUCCESS,
          data: {
            capabilities: [
              'Voice documentation of home visits (Telugu, English, mixed)',
              'Household registration and search',
              'Beneficiary records lookup',
              'Follow-up task tracking and completion',
            ],
            assignedVillage: worker.village?.name || 'Assigned Village',
          },
        };

      case IntentType.UNSUPPORTED:
      default:
        return {
          status: ExecutionStatus.UNSUPPORTED,
          data: null,
        };
    }
  }

  // ─────────────────────────────────────────────────────────────
  // RETRIEVAL HANDLERS
  // ─────────────────────────────────────────────────────────────

  private static async handleRetrieveVisitHistory(
    worker: AuthenticatedWorker,
    params: ExtractedParameters,
    conversationContext?: ActiveConversationContext
  ): Promise<DispatchResult> {
    const whereClause: Record<string, unknown> = {
      workerId: worker.id,
      household: {
        villageId: worker.villageId,
      },
    };

    let resolvedHhId: string | null = null;

    // If household code, candidate, landmark, or conversation active household is provided, attempt resolution
    if (params.householdCode || params.householdId || params.landmark || (params.householdCandidates && params.householdCandidates.length > 0) || conversationContext?.activeHouseholdId) {
      const hhRes = await EntityResolver.resolveHousehold(worker, params, conversationContext);
      if (hhRes.resolved && hhRes.household) {
        whereClause.householdId = hhRes.household.id;
        resolvedHhId = hhRes.household.id;
      } else if (hhRes.isAmbiguous) {
        return {
          status: ExecutionStatus.CLARIFICATION_NEEDED,
          data: null,
          customMessage: hhRes.clarificationMessage,
          clarificationQuestion: hhRes.clarificationMessage,
        };
      } else if (params.householdCode) {
        whereClause.household = {
          villageId: worker.villageId,
          householdCode: { contains: params.householdCode, mode: 'insensitive' },
        };
      }
    }

    if (params.beneficiaryName) {
      whereClause.visitBeneficiaries = {
        some: {
          beneficiary: {
            fullName: { contains: params.beneficiaryName, mode: 'insensitive' },
          },
        },
      };
    }

    const visits = await prisma.visit.findMany({
      where: whereClause,
      include: {
        household: {
          select: {
            id: true,
            householdCode: true,
            address: true,
          },
        },
        visitBeneficiaries: {
          include: {
            beneficiary: {
              select: {
                id: true,
                fullName: true,
                gender: true,
                dateOfBirth: true,
              },
            },
          },
        },
      },
      orderBy: { visitDate: 'desc' },
      take: 20,
    });

    return {
      status: ExecutionStatus.SUCCESS,
      data: {
        total: visits.length,
        visits,
      },
      resolvedHouseholdId: resolvedHhId,
    };
  }

  private static async handleSearchHouseholds(
    worker: AuthenticatedWorker,
    params: ExtractedParameters
  ): Promise<DispatchResult> {
    const search = params.searchQuery || params.householdCode || '';

    const whereClause: Record<string, unknown> = {
      villageId: worker.villageId,
    };

    if (search.trim()) {
      whereClause.OR = [
        { householdCode: { contains: search, mode: 'insensitive' } },
        { address: { contains: search, mode: 'insensitive' } },
        {
          beneficiaries: {
            some: {
              fullName: { contains: search, mode: 'insensitive' },
            },
          },
        },
      ];
    }

    const households = await prisma.household.findMany({
      where: whereClause,
      include: {
        beneficiaries: {
          select: {
            id: true,
            fullName: true,
            gender: true,
            dateOfBirth: true,
          },
        },
        _count: {
          select: { beneficiaries: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });

    return {
      status: ExecutionStatus.SUCCESS,
      data: {
        total: households.length,
        households,
      },
    };
  }

  private static async handleRetrieveHousehold(
    worker: AuthenticatedWorker,
    params: ExtractedParameters,
    conversationContext?: ActiveConversationContext
  ): Promise<DispatchResult> {
    if (
      !params.householdCode &&
      !params.householdId &&
      !params.landmark &&
      !params.address &&
      !params.searchQuery &&
      !params.beneficiaryName &&
      !conversationContext?.activeHouseholdId
    ) {
      return {
        status: ExecutionStatus.CLARIFICATION_NEEDED,
        data: null,
        clarificationQuestion: 'Which household code or ID would you like to retrieve?',
      };
    }

    const resolution = await EntityResolver.resolveHousehold(worker, params, conversationContext);
    if (!resolution.resolved) {
      if (resolution.isAmbiguous) {
        return {
          status: ExecutionStatus.CLARIFICATION_NEEDED,
          data: null,
          customMessage: resolution.clarificationMessage,
          clarificationQuestion: resolution.clarificationMessage,
        };
      }
      return {
        status: ExecutionStatus.CLARIFICATION_NEEDED,
        data: null,
        customMessage: resolution.errorMessage || `No household matching '${params.householdCode || params.householdId || params.landmark}' was found in your assigned village.`,
        clarificationQuestion: resolution.clarificationMessage || 'Would you like to search by address or register this household?',
      };
    }

    const household = await prisma.household.findFirst({
      where: {
        id: resolution.household.id,
        villageId: worker.villageId,
      },
      include: {
        beneficiaries: true,
        visits: {
          orderBy: { visitDate: 'desc' },
          take: 5,
        },
        followUps: {
          where: { status: 'pending' },
          orderBy: { dueDate: 'asc' },
        },
      },
    });

    if (!household) {
      return {
        status: ExecutionStatus.CLARIFICATION_NEEDED,
        data: null,
        customMessage: `No household matching '${params.householdCode || params.householdId}' was found in your assigned village.`,
        clarificationQuestion: 'Would you like to search by address or register this household?',
      };
    }

    return {
      status: ExecutionStatus.SUCCESS,
      data: household,
      resolvedHouseholdId: household.id,
    };
  }

  private static async handleRetrieveBeneficiary(
    worker: AuthenticatedWorker,
    params: ExtractedParameters,
    conversationContext?: ActiveConversationContext
  ): Promise<DispatchResult> {
    let name = params.beneficiaryName || params.fullName;
    if (!name && !params.beneficiaryId && conversationContext?.activeBeneficiaryName) {
      name = conversationContext.activeBeneficiaryName;
    }

    if (!name && !params.beneficiaryId) {
      return {
        status: ExecutionStatus.CLARIFICATION_NEEDED,
        data: null,
        clarificationQuestion: 'Which beneficiary name are you looking for?',
      };
    }

    const beneficiaries = await prisma.beneficiary.findMany({
      where: {
        household: {
          villageId: worker.villageId,
        },
        ...(params.beneficiaryId ? { id: params.beneficiaryId } : {}),
        ...(name ? { fullName: { contains: name, mode: 'insensitive' } } : {}),
      },
      include: {
        household: {
          select: {
            id: true,
            householdCode: true,
            address: true,
          },
        },
      },
      take: 10,
    });

    const singleMatch = beneficiaries.length === 1 ? beneficiaries[0] : null;

    return {
      status: ExecutionStatus.SUCCESS,
      data: {
        total: beneficiaries.length,
        beneficiaries,
      },
      resolvedHouseholdId: singleMatch ? singleMatch.household.id : null,
      resolvedBeneficiaryId: singleMatch ? singleMatch.id : null,
    };
  }

  private static async handleRetrievePendingFollowUps(
    worker: AuthenticatedWorker,
    _params: ExtractedParameters
  ): Promise<DispatchResult> {
    const followUps = await prisma.followUp.findMany({
      where: {
        workerId: worker.id,
        status: 'pending',
      },
      include: {
        household: {
          select: {
            id: true,
            householdCode: true,
            address: true,
          },
        },
        beneficiary: {
          select: {
            id: true,
            fullName: true,
          },
        },
      },
      orderBy: { dueDate: 'asc' },
      take: 20,
    });

    return {
      status: ExecutionStatus.SUCCESS,
      data: {
        total: followUps.length,
        followUps,
      },
    };
  }

  private static async handleRetrieveFollowUps(
    worker: AuthenticatedWorker,
    params: ExtractedParameters
  ): Promise<DispatchResult> {
    const followUps = await prisma.followUp.findMany({
      where: {
        workerId: worker.id,
        ...(params.status ? { status: params.status as any } : {}),
        ...(params.beneficiaryName
          ? {
              beneficiary: {
                fullName: { contains: params.beneficiaryName, mode: 'insensitive' },
              },
            }
          : {}),
      },
      include: {
        household: {
          select: {
            id: true,
            householdCode: true,
            address: true,
          },
        },
        beneficiary: {
          select: {
            id: true,
            fullName: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });

    return {
      status: ExecutionStatus.SUCCESS,
      data: {
        total: followUps.length,
        followUps,
      },
    };
  }

  private static async handleRetrieveWorkerSummary(
    worker: AuthenticatedWorker
  ): Promise<DispatchResult> {
    const [householdCount, pendingFollowUpCount, recentVisitsCount] = await Promise.all([
      prisma.household.count({ where: { villageId: worker.villageId } }),
      prisma.followUp.count({ where: { workerId: worker.id, status: 'pending' } }),
      prisma.visit.count({ where: { workerId: worker.id } }),
    ]);

    return {
      status: ExecutionStatus.SUCCESS,
      data: {
        worker: {
          id: worker.id,
          fullName: worker.fullName,
          villageName: worker.village?.name || 'Assigned Village',
        },
        householdCount,
        pendingFollowUpCount,
        recentVisitsCount,
      },
    };
  }

  // ─────────────────────────────────────────────────────────────
  // WRITE HANDLERS (Confirmation Enforced)
  // ─────────────────────────────────────────────────────────────

  private static async handleCreateVisit(
    worker: AuthenticatedWorker,
    params: ExtractedParameters,
    confirmed: boolean,
    language?: string,
    conversationContext?: ActiveConversationContext
  ): Promise<DispatchResult> {
    // 1. Resolve Household within Worker's Village using EntityResolver
    const resolution = await EntityResolver.resolveHousehold(worker, params, conversationContext);
    if (!resolution.resolved) {
      if (resolution.isAmbiguous) {
        return {
          status: ExecutionStatus.CLARIFICATION_NEEDED,
          data: null,
          customMessage: resolution.clarificationMessage,
          clarificationQuestion: resolution.clarificationMessage,
        };
      }
      return {
        status: ExecutionStatus.CLARIFICATION_NEEDED,
        data: null,
        customMessage: resolution.errorMessage,
        clarificationQuestion: resolution.clarificationMessage,
      };
    }

    const household = resolution.household;

    // 2. Resolve Beneficiary if mentioned
    let beneficiaryIds: string[] = [];
    let matchedBeneficiaryName: string | undefined = undefined;

    if (params.beneficiaryName) {
      const benRes = EntityResolver.resolveBeneficiary(household, params.beneficiaryName, conversationContext);
      if (benRes.resolved && benRes.beneficiary) {
        beneficiaryIds.push(benRes.beneficiary.id);
        matchedBeneficiaryName = benRes.beneficiary.fullName;
      } else if (benRes.isAmbiguous) {
        const names = benRes.ambiguousCandidates?.map((b: any) => b.fullName).join(', ');
        return {
          status: ExecutionStatus.CLARIFICATION_NEEDED,
          data: null,
          customMessage: `Multiple beneficiaries matching '${params.beneficiaryName}' found in household ${household.householdCode} (${names}). Please specify the full name.`,
          clarificationQuestion: `Which beneficiary did you visit in household ${household.householdCode}: ${names}?`,
        };
      }
    }

    // 3. Follow-up draft if follow-up date or title is indicated
    const followUpDueDate = params.followUpDate || params.dueDate;
    const followUpDraft = followUpDueDate
      ? {
          title: params.followUpTitle || (matchedBeneficiaryName ? `Follow-up checkup for ${matchedBeneficiaryName}` : 'Follow-up checkup'),
          dueDate: followUpDueDate,
          description: params.followUpDescription || `Follow-up scheduled from visit on ${params.visitDate ? params.visitDate.split('T')[0] : new Date().toISOString().split('T')[0]}`,
          beneficiaryId: beneficiaryIds[0] || null,
        }
      : undefined;

    const visitDraft = {
      householdId: household.id,
      householdCode: household.householdCode,
      householdAddress: household.address,
      visitDate: params.visitDate || new Date().toISOString(),
      summary: params.summary || 'Regular home visit',
      notes: params.notes || null,
      language: params.language || language || 'te',
      beneficiaryIds,
      beneficiaryName: matchedBeneficiaryName || params.beneficiaryName,
      followUpDraft,
    };

    // 4. Confirmation Guard: If not confirmed, return draft for review
    if (!confirmed) {
      return {
        status: ExecutionStatus.CONFIRMATION_REQUIRED,
        data: {
          draftType: 'visit',
          draft: visitDraft,
          resolvedHousehold: {
            id: household.id,
            code: household.householdCode,
            address: household.address,
          },
          matchStage: resolution.matchStage,
        },
        resolvedHouseholdId: household.id,
        resolvedBeneficiaryId: beneficiaryIds[0] || null,
      };
    }

    // 5. Persistence after explicit confirmation
    const mappedLang = (visitDraft.language === 'mixed' ? 'te-en' : visitDraft.language) as 'te' | 'en' | 'te-en';
    const validatedBody = createVisitBodySchema.parse({
      householdId: visitDraft.householdId,
      visitDate: visitDraft.visitDate,
      language: mappedLang,
      summary: visitDraft.summary,
      notes: visitDraft.notes || undefined,
      beneficiaryIds: visitDraft.beneficiaryIds,
    });

    // Check for duplicate submission within last 30 seconds to prevent accidental duplicate persistence
    const recentDuplicate = await prisma.visit.findFirst({
      where: {
        workerId: worker.id,
        householdId: validatedBody.householdId,
        summary: validatedBody.summary,
        createdAt: {
          gte: new Date(Date.now() - 30000),
        },
      },
      include: {
        household: {
          select: {
            id: true,
            householdCode: true,
            address: true,
          },
        },
        visitBeneficiaries: {
          include: {
            beneficiary: {
              select: {
                id: true,
                fullName: true,
              },
            },
          },
        },
      },
    });

    if (recentDuplicate) {
      return {
        status: ExecutionStatus.SUCCESS,
        data: {
          ...recentDuplicate,
          createdFollowUp: null,
          isDuplicate: true,
        },
      };
    }

    // Atomic database transaction for visit and optional follow-up
    const result = await prisma.$transaction(async (tx) => {
      const visit = await tx.visit.create({
        data: {
          workerId: worker.id,
          householdId: validatedBody.householdId,
          visitDate: new Date(validatedBody.visitDate),
          language: validatedBody.language,
          summary: validatedBody.summary,
          notes: validatedBody.notes || null,
          visitBeneficiaries: {
            create: validatedBody.beneficiaryIds.map((bId) => ({
              beneficiaryId: bId,
            })),
          },
        },
        include: {
          household: {
            select: {
              id: true,
              householdCode: true,
              address: true,
            },
          },
          visitBeneficiaries: {
            include: {
              beneficiary: {
                select: {
                  id: true,
                  fullName: true,
                },
              },
            },
          },
        },
      });

      let followUp = null;
      if (followUpDraft && followUpDraft.dueDate) {
        followUp = await tx.followUp.create({
          data: {
            workerId: worker.id,
            householdId: household.id,
            beneficiaryId: followUpDraft.beneficiaryId || null,
            sourceVisitId: visit.id,
            title: followUpDraft.title,
            description: followUpDraft.description || null,
            dueDate: new Date(followUpDraft.dueDate),
            status: 'pending',
          },
          include: {
            household: {
              select: {
                id: true,
                householdCode: true,
                address: true,
              },
            },
            beneficiary: {
              select: {
                id: true,
                fullName: true,
              },
            },
          },
        });
      }

      return {
        ...visit,
        createdFollowUp: followUp,
      };
    });

    return {
      status: ExecutionStatus.SUCCESS,
      data: result,
      resolvedHouseholdId: household.id,
      resolvedBeneficiaryId: beneficiaryIds[0] || null,
    };
  }

  private static async handleCreateFollowUp(
    worker: AuthenticatedWorker,
    params: ExtractedParameters,
    confirmed: boolean,
    conversationContext?: ActiveConversationContext
  ): Promise<DispatchResult> {
    const resolution = await EntityResolver.resolveHousehold(worker, params, conversationContext);
    if (!resolution.resolved) {
      if (resolution.isAmbiguous) {
        return {
          status: ExecutionStatus.CLARIFICATION_NEEDED,
          data: null,
          customMessage: resolution.clarificationMessage,
          clarificationQuestion: resolution.clarificationMessage,
        };
      }
      return {
        status: ExecutionStatus.CLARIFICATION_NEEDED,
        data: null,
        customMessage: resolution.errorMessage,
        clarificationQuestion: resolution.clarificationMessage || 'Which household is this follow-up scheduled for?',
      };
    }
    const household = resolution.household;

    let beneficiaryId: string | undefined = undefined;
    let matchedBeneficiaryName: string | undefined = undefined;
    if (params.beneficiaryName && household.beneficiaries) {
      const benRes = EntityResolver.resolveBeneficiary(household, params.beneficiaryName, conversationContext);
      if (benRes.resolved && benRes.beneficiary) {
        beneficiaryId = benRes.beneficiary.id;
        matchedBeneficiaryName = benRes.beneficiary.fullName;
      }
    }

    const followUpDraft = {
      householdId: household.id,
      householdCode: household.householdCode,
      beneficiaryId,
      beneficiaryName: matchedBeneficiaryName || params.beneficiaryName,
      title: params.title || 'Scheduled follow-up',
      description: params.description || null,
      dueDate: params.dueDate || params.followUpDate || new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      status: 'pending' as const,
    };

    if (!confirmed) {
      return {
        status: ExecutionStatus.CONFIRMATION_REQUIRED,
        data: {
          draftType: 'follow_up',
          draft: followUpDraft,
        },
        resolvedHouseholdId: household.id,
        resolvedBeneficiaryId: beneficiaryId || null,
      };
    }

    const validatedBody = createFollowUpBodySchema.parse({
      householdId: followUpDraft.householdId,
      beneficiaryId: followUpDraft.beneficiaryId,
      title: followUpDraft.title,
      description: followUpDraft.description || undefined,
      dueDate: followUpDraft.dueDate,
    });

    // Check for duplicate follow-up within last 10 seconds to prevent double-writes
    const recentFollowUp = await prisma.followUp.findFirst({
      where: {
        workerId: worker.id,
        householdId: validatedBody.householdId,
        title: validatedBody.title,
        createdAt: {
          gte: new Date(Date.now() - 10000),
        },
      },
      include: {
        household: {
          select: {
            id: true,
            householdCode: true,
            address: true,
          },
        },
        beneficiary: {
          select: {
            id: true,
            fullName: true,
          },
        },
      },
    });

    if (recentFollowUp) {
      return {
        status: ExecutionStatus.SUCCESS,
        data: {
          ...recentFollowUp,
          isDuplicate: true,
        },
      };
    }

    const createdFollowUp = await prisma.followUp.create({
      data: {
        workerId: worker.id,
        householdId: validatedBody.householdId,
        beneficiaryId: validatedBody.beneficiaryId || null,
        title: validatedBody.title,
        description: validatedBody.description || null,
        dueDate: validatedBody.dueDate ? new Date(validatedBody.dueDate) : null,
        status: 'pending',
      },
      include: {
        household: {
          select: {
            id: true,
            householdCode: true,
            address: true,
          },
        },
        beneficiary: {
          select: {
            id: true,
            fullName: true,
          },
        },
      },
    });

    return {
      status: ExecutionStatus.SUCCESS,
      data: createdFollowUp,
      resolvedHouseholdId: household.id,
      resolvedBeneficiaryId: beneficiaryId || null,
    };
  }

  private static async handleCreateHousehold(
    worker: AuthenticatedWorker,
    params: ExtractedParameters,
    confirmed: boolean
  ): Promise<DispatchResult> {
    if (!params.address) {
      return {
        status: ExecutionStatus.CLARIFICATION_NEEDED,
        data: null,
        clarificationQuestion: 'What is the address or landmark of the household you want to register?',
      };
    }

    const generatedCode = params.householdCode || `HH-${Date.now().toString().slice(-4)}`;

    const draft = {
      householdCode: generatedCode,
      address: params.address,
      villageId: worker.villageId,
      villageName: worker.village?.name,
    };

    if (!confirmed) {
      return {
        status: ExecutionStatus.CONFIRMATION_REQUIRED,
        data: {
          draftType: 'household',
          draft,
        },
      };
    }

    const validatedBody = createHouseholdSchema.parse({
      householdCode: draft.householdCode,
      address: draft.address,
    });

    const createdHousehold = await prisma.household.create({
      data: {
        villageId: worker.villageId,
        householdCode: validatedBody.householdCode,
        address: validatedBody.address || null,
      },
    });

    return {
      status: ExecutionStatus.SUCCESS,
      data: createdHousehold,
    };
  }

  private static async handleRegisterBeneficiary(
    worker: AuthenticatedWorker,
    params: ExtractedParameters,
    confirmed: boolean,
    conversationContext?: ActiveConversationContext
  ): Promise<DispatchResult> {
    const fullName = params.fullName || params.beneficiaryName;
    if (!fullName) {
      return {
        status: ExecutionStatus.CLARIFICATION_NEEDED,
        data: null,
        clarificationQuestion: 'What is the full name of the beneficiary?',
      };
    }

    // Resolve household
    const resolution = await EntityResolver.resolveHousehold(worker, params, conversationContext);
    if (!resolution.resolved) {
      return {
        status: ExecutionStatus.CLARIFICATION_NEEDED,
        data: null,
        customMessage: resolution.isAmbiguous ? resolution.clarificationMessage : resolution.errorMessage,
        clarificationQuestion: `Which household should ${fullName} be registered into? Please provide the household code or address.`,
      };
    }
    const household = resolution.household;

    const draft = {
      householdId: household.id,
      householdCode: household.householdCode,
      fullName,
      gender: params.gender || undefined,
      dateOfBirth: params.dateOfBirth || undefined,
    };

    if (!confirmed) {
      return {
        status: ExecutionStatus.CONFIRMATION_REQUIRED,
        data: {
          draftType: 'beneficiary',
          draft,
        },
        resolvedHouseholdId: household.id,
      };
    }

    const validatedBody = createBeneficiarySchema.parse({
      fullName: draft.fullName,
      gender: draft.gender,
      dateOfBirth: draft.dateOfBirth,
    });

    const createdBeneficiary = await prisma.beneficiary.create({
      data: {
        householdId: household.id,
        fullName: validatedBody.fullName,
        gender: validatedBody.gender || null,
        dateOfBirth: validatedBody.dateOfBirth ? new Date(validatedBody.dateOfBirth) : null,
      },
    });

    return {
      status: ExecutionStatus.SUCCESS,
      data: createdBeneficiary,
      resolvedHouseholdId: household.id,
      resolvedBeneficiaryId: createdBeneficiary.id,
    };
  }

  private static async handleUpdateHousehold(
    worker: AuthenticatedWorker,
    params: ExtractedParameters,
    confirmed: boolean,
    conversationContext?: ActiveConversationContext
  ): Promise<DispatchResult> {
    const hhCode = params.householdCode;
    const hhId = params.householdId;

    if (!hhCode && !hhId && !params.landmark && !params.address && !conversationContext?.activeHouseholdId) {
      return {
        status: ExecutionStatus.CLARIFICATION_NEEDED,
        data: null,
        clarificationQuestion: 'Which household would you like to update?',
      };
    }

    const resolution = await EntityResolver.resolveHousehold(worker, params, conversationContext);
    if (!resolution.resolved) {
      return {
        status: ExecutionStatus.CLARIFICATION_NEEDED,
        data: null,
        customMessage: resolution.isAmbiguous ? resolution.clarificationMessage : `Household '${hhCode || hhId || 'unknown'}' not found in your village.`,
        clarificationQuestion: resolution.clarificationMessage || 'Which household would you like to update?',
      };
    }
    const household = resolution.household;

    const draft = {
      householdId: household.id,
      householdCode: household.householdCode,
      currentAddress: household.address,
      newAddress: params.address || household.address,
    };

    if (!confirmed) {
      return {
        status: ExecutionStatus.CONFIRMATION_REQUIRED,
        data: {
          draftType: 'update_household',
          draft,
        },
        resolvedHouseholdId: household.id,
      };
    }

    const validatedBody = updateHouseholdSchema.parse({
      address: draft.newAddress || undefined,
    });

    const updated = await prisma.household.update({
      where: { id: household.id },
      data: {
        address: validatedBody.address,
      },
    });

    return {
      status: ExecutionStatus.SUCCESS,
      data: updated,
      resolvedHouseholdId: household.id,
    };
  }

  private static async handleUpdateVisit(
    worker: AuthenticatedWorker,
    params: ExtractedParameters,
    confirmed: boolean,
    conversationContext?: ActiveConversationContext
  ): Promise<DispatchResult> {
    const hhCode = params.householdCode;
    const hhId = params.householdId;

    if (!hhCode && !hhId && !params.landmark && !params.address && !conversationContext?.activeHouseholdId) {
      return {
        status: ExecutionStatus.CLARIFICATION_NEEDED,
        data: null,
        clarificationQuestion: 'Which household visit would you like to update?',
      };
    }

    const resolution = await EntityResolver.resolveHousehold(worker, params, conversationContext);
    if (!resolution.resolved) {
      return {
        status: ExecutionStatus.CLARIFICATION_NEEDED,
        data: null,
        customMessage: resolution.isAmbiguous ? resolution.clarificationMessage : `Household '${hhCode || hhId || 'unknown'}' not found in your village.`,
        clarificationQuestion: resolution.clarificationMessage || 'Which household visit would you like to update?',
      };
    }
    const household = resolution.household;

    // Look for the existing visit to update (scoped strictly to the authenticated worker and resolved household)
    const existingVisit = await prisma.visit.findFirst({
      where: {
        workerId: worker.id,
        householdId: household.id,
      },
      orderBy: { visitDate: 'desc' },
      include: {
        household: {
          select: {
            id: true,
            householdCode: true,
            address: true,
          },
        },
        visitBeneficiaries: {
          include: {
            beneficiary: {
              select: {
                id: true,
                fullName: true,
                dateOfBirth: true,
                gender: true,
              },
            },
          },
        },
      },
    });

    if (!existingVisit) {
      return {
        status: ExecutionStatus.CLARIFICATION_NEEDED,
        data: null,
        customMessage: `No previous visit record found for household ${household.householdCode} to update. Would you like to record a new visit?`,
        clarificationQuestion: `No previous visit record found for household ${household.householdCode} to update. Would you like to record a new visit?`,
        resolvedHouseholdId: household.id,
      };
    }

    const updatedSummary = params.summary || existingVisit.summary;
    const updatedNotes = params.notes !== undefined ? params.notes : existingVisit.notes;

    const draft = {
      visitId: existingVisit.id,
      householdId: household.id,
      householdCode: household.householdCode,
      householdAddress: household.address,
      visitDate: existingVisit.visitDate.toISOString(),
      summary: updatedSummary,
      previousSummary: existingVisit.summary,
      notes: updatedNotes,
    };

    if (!confirmed) {
      return {
        status: ExecutionStatus.CONFIRMATION_REQUIRED,
        data: {
          draftType: 'update_visit',
          draft,
          resolvedHousehold: {
            id: household.id,
            code: household.householdCode,
            address: household.address,
          },
        },
        resolvedHouseholdId: household.id,
      };
    }

    // Atomic update after explicit confirmation
    const updated = await prisma.visit.update({
      where: { id: existingVisit.id },
      data: {
        summary: updatedSummary,
        notes: updatedNotes,
      },
      include: {
        household: {
          select: {
            id: true,
            householdCode: true,
            address: true,
          },
        },
        visitBeneficiaries: {
          include: {
            beneficiary: {
              select: {
                id: true,
                fullName: true,
                dateOfBirth: true,
                gender: true,
              },
            },
          },
        },
      },
    });

    return {
      status: ExecutionStatus.SUCCESS,
      data: {
        ...updated,
        beneficiaries: updated.visitBeneficiaries.map((vb) => vb.beneficiary),
      },
      resolvedHouseholdId: household.id,
    };
  }

  private static async handleUpdateFollowUp(
    worker: AuthenticatedWorker,
    params: ExtractedParameters,
    confirmed: boolean
  ): Promise<DispatchResult> {
    const followUp = await prisma.followUp.findFirst({
      where: {
        workerId: worker.id,
        ...(params.followUpId ? { id: params.followUpId } : {}),
        ...(params.title ? { title: { contains: params.title, mode: 'insensitive' } } : {}),
      },
      include: { household: true },
    });

    if (!followUp) {
      return {
        status: ExecutionStatus.CLARIFICATION_NEEDED,
        data: null,
        clarificationQuestion: 'Which follow-up task would you like to update?',
      };
    }

    const draft = {
      followUpId: followUp.id,
      title: followUp.title,
      currentDueDate: followUp.dueDate?.toISOString().split('T')[0],
      newDueDate: params.dueDate ? params.dueDate.split('T')[0] : followUp.dueDate?.toISOString().split('T')[0],
      householdCode: followUp.household.householdCode,
    };

    if (!confirmed) {
      return {
        status: ExecutionStatus.CONFIRMATION_REQUIRED,
        data: {
          draftType: 'update_follow_up',
          draft,
        },
      };
    }

    const validatedBody = updateFollowUpBodySchema.parse({
      dueDate: draft.newDueDate,
    });

    const updated = await prisma.followUp.update({
      where: { id: followUp.id },
      data: {
        dueDate: validatedBody.dueDate ? new Date(validatedBody.dueDate) : followUp.dueDate,
      },
    });

    return {
      status: ExecutionStatus.SUCCESS,
      data: updated,
    };
  }

  private static async handleCompleteFollowUp(
    worker: AuthenticatedWorker,
    params: ExtractedParameters,
    confirmed: boolean
  ): Promise<DispatchResult> {
    const titleOrName = params.title || params.beneficiaryName;
    const followUp = await prisma.followUp.findFirst({
      where: {
        workerId: worker.id,
        status: 'pending',
        ...(params.followUpId ? { id: params.followUpId } : {}),
        ...(titleOrName ? {
          OR: [
            { title: { contains: titleOrName, mode: 'insensitive' } },
            { beneficiary: { fullName: { contains: titleOrName, mode: 'insensitive' } } },
          ],
        } : {}),
      },
      include: { household: true, beneficiary: true },
    });

    if (!followUp) {
      return {
        status: ExecutionStatus.CLARIFICATION_NEEDED,
        data: null,
        clarificationQuestion: 'Which pending follow-up task would you like to mark as completed?',
      };
    }

    const draft = {
      followUpId: followUp.id,
      title: followUp.title,
      householdCode: followUp.household?.householdCode,
      beneficiaryName: followUp.beneficiary?.fullName,
      status: 'completed',
      completedAt: new Date().toISOString(),
    };

    if (!confirmed) {
      return {
        status: ExecutionStatus.CONFIRMATION_REQUIRED,
        data: {
          draftType: 'complete_follow_up',
          draft,
        },
        resolvedHouseholdId: followUp.householdId,
        resolvedBeneficiaryId: followUp.beneficiaryId || null,
      };
    }

    const updated = await prisma.followUp.update({
      where: { id: followUp.id },
      data: {
        status: 'completed',
        completedAt: new Date(),
      },
    });

    return {
      status: ExecutionStatus.SUCCESS,
      data: updated,
      resolvedHouseholdId: followUp.householdId,
      resolvedBeneficiaryId: followUp.beneficiaryId || null,
    };
  }
}
