export interface ConversationTurnDto {
  id: string;
  conversationId: string;
  turnIndex: number;
  userTranscript: string;
  detectedIntent: string | null;
  resolvedHouseholdId: string | null;
  resolvedBeneficiaryId: string | null;
  systemResponse: string | null;
  executionStatus: string | null;
  createdAt: Date;
}

export interface ActiveConversationContext {
  conversationId: string;
  activeHouseholdId?: string | null;
  activeHouseholdCode?: string | null;
  activeHousehold?: {
    id: string;
    householdCode: string | null;
    address: string | null;
    beneficiaries: Array<{
      id: string;
      fullName: string;
      dateOfBirth: Date | null;
      gender: string | null;
    }>;
  } | null;
  activeBeneficiaryId?: string | null;
  activeBeneficiaryName?: string | null;
  lastIntent?: string | null;
  lastExecutionStatus?: string | null;
  pendingClarification?: {
    intent?: string | null;
    question?: string | null;
  } | null;
  pendingConfirmation?: {
    intent?: string | null;
    prompt?: string | null;
    lastTurnIndex?: number;
    userTranscript?: string | null;
  } | null;
  recentTurns: ConversationTurnDto[];
}
