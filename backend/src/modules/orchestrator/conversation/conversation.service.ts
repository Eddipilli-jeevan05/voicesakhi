import { prisma } from '../../../config/db';
import { ActiveConversationContext, ConversationTurnDto } from './conversation.types';

export class ConversationService {
  /**
   * Retrieves an existing active conversation or creates a new one for the worker.
   * If a conversationId is explicitly requested, verifies that it belongs to the authenticated worker.
   */
  public static async getOrCreateActiveConversation(
    workerId: string,
    conversationId?: string
  ): Promise<{ id: string; isNew: boolean }> {
    if (conversationId) {
      const existing = await prisma.conversation.findFirst({
        where: {
          id: conversationId,
          workerId,
        },
      });

      if (existing) {
        return { id: existing.id, isNew: false };
      }
      // If conversationId does not exist or belongs to another worker, fail-safe create a new conversation for this worker
    }

    // Check for an existing active conversation for this worker
    const active = await prisma.conversation.findFirst({
      where: {
        workerId,
        isActive: true,
      },
      orderBy: { updatedAt: 'desc' },
    });

    if (active) {
      return { id: active.id, isNew: false };
    }

    // Create a new active conversation
    const created = await prisma.conversation.create({
      data: {
        workerId,
        isActive: true,
      },
    });

    return { id: created.id, isNew: true };
  }

  /**
   * Loads context from the active conversation:
   * - Retrieves recent turns
   * - Identifies active household and active beneficiary from prior turns
   * - Identifies pending clarification questions
   */
  public static async getConversationContext(
    workerId: string,
    conversationId: string,
    turnLimit: number = 5
  ): Promise<ActiveConversationContext> {
    // Ensure conversation belongs to worker
    const conversation = await prisma.conversation.findFirst({
      where: { id: conversationId, workerId },
    });

    if (!conversation) {
      return {
        conversationId,
        recentTurns: [],
      };
    }

    // Fetch the latest N turns
    const turns = await prisma.conversationTurn.findMany({
      where: { conversationId, workerId },
      orderBy: { turnIndex: 'desc' },
      take: turnLimit,
    });

    // Reverse to chronological order
    const chronologicalTurns: ConversationTurnDto[] = turns.reverse().map((t) => ({
      id: t.id,
      conversationId: t.conversationId,
      turnIndex: t.turnIndex,
      userTranscript: t.userTranscript,
      detectedIntent: t.detectedIntent,
      resolvedHouseholdId: t.resolvedHouseholdId,
      resolvedBeneficiaryId: t.resolvedBeneficiaryId,
      systemResponse: t.systemResponse,
      executionStatus: t.executionStatus,
      createdAt: t.createdAt,
    }));

    // Find the most recently resolved household ID
    let activeHouseholdId: string | null = null;
    let activeBeneficiaryId: string | null = null;

    // Scan backwards from most recent turn
    for (let i = chronologicalTurns.length - 1; i >= 0; i--) {
      const turn = chronologicalTurns[i];
      if (!activeHouseholdId && turn.resolvedHouseholdId) {
        activeHouseholdId = turn.resolvedHouseholdId;
      }
      if (!activeBeneficiaryId && turn.resolvedBeneficiaryId) {
        activeBeneficiaryId = turn.resolvedBeneficiaryId;
      }
      if (activeHouseholdId && activeBeneficiaryId) break;
    }

    // Fetch household details if activeHouseholdId is found
    let activeHousehold = null;
    let activeHouseholdCode: string | null = null;

    if (activeHouseholdId) {
      activeHousehold = await prisma.household.findUnique({
        where: { id: activeHouseholdId },
        include: {
          beneficiaries: {
            select: {
              id: true,
              fullName: true,
              dateOfBirth: true,
              gender: true,
            },
          },
        },
      });

      if (activeHousehold) {
        activeHouseholdCode = activeHousehold.householdCode;
      } else {
        activeHouseholdId = null;
      }
    }

    // Fetch beneficiary name if activeBeneficiaryId is found
    let activeBeneficiaryName: string | null = null;
    if (activeBeneficiaryId) {
      const ben = await prisma.beneficiary.findUnique({
        where: { id: activeBeneficiaryId },
        select: { fullName: true },
      });
      if (ben) {
        activeBeneficiaryName = ben.fullName;
      } else {
        activeBeneficiaryId = null;
      }
    }

    const lastTurn = chronologicalTurns.length > 0
      ? chronologicalTurns[chronologicalTurns.length - 1]
      : null;

    let pendingClarification: { intent?: string | null; question?: string | null } | null = null;
    if (lastTurn && lastTurn.executionStatus === 'clarification_needed') {
      pendingClarification = {
        intent: lastTurn.detectedIntent,
        question: lastTurn.systemResponse,
      };
    }

    let pendingConfirmation: { intent?: string | null; prompt?: string | null; lastTurnIndex?: number; userTranscript?: string | null } | null = null;
    if (lastTurn && (lastTurn.executionStatus === 'confirmation_required' || lastTurn.executionStatus === 'draft')) {
      pendingConfirmation = {
        intent: lastTurn.detectedIntent,
        prompt: lastTurn.systemResponse,
        lastTurnIndex: lastTurn.turnIndex,
        userTranscript: lastTurn.userTranscript,
      };
    }

    return {
      conversationId,
      activeHouseholdId,
      activeHouseholdCode,
      activeHousehold,
      activeBeneficiaryId,
      activeBeneficiaryName,
      lastIntent: lastTurn ? lastTurn.detectedIntent : null,
      lastExecutionStatus: lastTurn ? lastTurn.executionStatus : null,
      pendingClarification,
      pendingConfirmation,
      recentTurns: chronologicalTurns,
    };
  }

  /**
   * Records a turn in the conversation.
   */
  public static async recordTurn(params: {
    conversationId: string;
    workerId: string;
    userTranscript: string;
    detectedIntent?: string;
    resolvedHouseholdId?: string | null;
    resolvedBeneficiaryId?: string | null;
    systemResponse?: string;
    executionStatus?: string;
  }): Promise<ConversationTurnDto> {
    const {
      conversationId,
      workerId,
      userTranscript,
      detectedIntent,
      resolvedHouseholdId,
      resolvedBeneficiaryId,
      systemResponse,
      executionStatus,
    } = params;

    // Determine next turn index
    const lastTurn = await prisma.conversationTurn.findFirst({
      where: { conversationId },
      orderBy: { turnIndex: 'desc' },
      select: { turnIndex: true },
    });

    const nextIndex = (lastTurn?.turnIndex ?? 0) + 1;

    // Create turn record and update conversation timestamp
    const [turn] = await prisma.$transaction([
      prisma.conversationTurn.create({
        data: {
          conversationId,
          workerId,
          turnIndex: nextIndex,
          userTranscript,
          detectedIntent: detectedIntent || null,
          resolvedHouseholdId: resolvedHouseholdId || null,
          resolvedBeneficiaryId: resolvedBeneficiaryId || null,
          systemResponse: systemResponse || null,
          executionStatus: executionStatus || null,
        },
      }),
      prisma.conversation.update({
        where: { id: conversationId },
        data: { updatedAt: new Date() },
      }),
    ]);

    return {
      id: turn.id,
      conversationId: turn.conversationId,
      turnIndex: turn.turnIndex,
      userTranscript: turn.userTranscript,
      detectedIntent: turn.detectedIntent,
      resolvedHouseholdId: turn.resolvedHouseholdId,
      resolvedBeneficiaryId: turn.resolvedBeneficiaryId,
      systemResponse: turn.systemResponse,
      executionStatus: turn.executionStatus,
      createdAt: turn.createdAt,
    };
  }

  /**
   * Resets active context by deactivating all active conversations for the worker
   * and starting a brand new one.
   */
  public static async startNewConversation(
    workerId: string,
    title?: string
  ): Promise<{ id: string }> {
    // Deactivate previous active conversations
    await prisma.conversation.updateMany({
      where: { workerId, isActive: true },
      data: { isActive: false },
    });

    // Create new active conversation
    const newConv = await prisma.conversation.create({
      data: {
        workerId,
        isActive: true,
        title: title || `Session ${new Date().toLocaleDateString('en-IN')}`,
      },
    });

    return { id: newConv.id };
  }

  /**
   * Deactivates a specific conversation for the worker.
   */
  public static async deactivateConversation(
    conversationId: string,
    workerId: string
  ): Promise<boolean> {
    const result = await prisma.conversation.updateMany({
      where: { id: conversationId, workerId },
      data: { isActive: false },
    });
    return result.count > 0;
  }
}
