import {
  IntentType,
  ExecutionStatus,
  OrchestratorResponse,
  StructuredIntent,
} from './orchestrator.types';

/**
 * Voice-ready response formatter for VoiceSakhi.
 * Produces clear, concise, conversational responses in English and Telugu.
 */
export class ResponseFormatter {
  public static formatResponse<T = unknown>(params: {
    status: ExecutionStatus;
    intent: IntentType;
    data: T | null;
    structuredIntent: StructuredIntent;
    confirmed: boolean;
    language?: string;
    customMessage?: string;
    clarificationQuestion?: string | null;
  }): OrchestratorResponse<T> {
    const { status, intent, data, structuredIntent, confirmed, language, customMessage } = params;
    const isTe = language === 'te';
    const effectiveClarification = params.clarificationQuestion || structuredIntent.clarificationQuestion;

    let message = customMessage;

    if (!message) {
      switch (status) {
        case ExecutionStatus.UNSUPPORTED:
          message = isTe
            ? 'ఈ అభ్యర్థన వాయిస్ సఖీ పరిధిలో లేదు. వాయిస్ సఖీ ఫీల్డ్‌వర్క్ రికార్డులు, గృహ సందర్శనలు మరియు ఫాలో-అప్‌లకు మాత్రమే సహాయపడుతుంది (వైద్య నిర్ధారణ లేదా మందుల సిఫార్సు చేయదు).'
            : "This request is outside VoiceSakhi's scope. VoiceSakhi assists with fieldwork documentation, household records, and follow-ups only (it does not provide clinical diagnoses or prescriptions).";
          break;

        case ExecutionStatus.CLARIFICATION_NEEDED:
          message = effectiveClarification || (isTe
            ? 'దయచేసి మీ అభ్యర్థనకు సంబంధించిన మరిన్ని వివరాలు అందించండి.'
            : 'Please clarify your request with more details.');
          break;

        case ExecutionStatus.CONFIRMATION_REQUIRED:
          message = this.getConfirmationMessage(intent, structuredIntent, isTe, data);
          break;

        case ExecutionStatus.SUCCESS:
          message = this.getSuccessMessage(intent, structuredIntent, data, isTe);
          break;

        case ExecutionStatus.ERROR:
        default:
          message = isTe
            ? 'అభ్యర్థనను ప్రాసెస్ చేయడంలో లోపం సంభవించింది. దయచేసి మళ్ళీ ప్రయత్నించండి.'
            : 'An error occurred while processing your request. Please try again.';
          break;
      }
    }

    const spokenText = this.generateSpokenText({
      status,
      intent,
      data,
      message,
      structuredIntent,
      language,
    });

    const opId =
      (data as any)?.id ||
      (data as any)?.visit?.id ||
      (data as any)?.household?.id ||
      (data as any)?.followUp?.id ||
      (data as any)?.draft?.id ||
      undefined;

    return {
      status,
      operationStatus: status,
      intent,
      message,
      displayText: message,
      spokenText,
      data,
      structuredResult: data,
      requiresConfirmation: structuredIntent.requiresConfirmation && !confirmed && status === ExecutionStatus.CONFIRMATION_REQUIRED,
      operationId: opId,
      actionPlan: {
        intent: structuredIntent.intent,
        entity: structuredIntent.entity,
        action: structuredIntent.action,
        requiresConfirmation: structuredIntent.requiresConfirmation,
        confirmed,
        missingFields: structuredIntent.missingFields,
        targetService: `${structuredIntent.entity}_service`,
      },
      clarificationQuestion: effectiveClarification,
    };
  }

  /**
   * Deterministic, action-specific spoken response generator.
   * Produces context-aware speech containing actual persisted/retrieved record details.
   * Never invents data, never claims success after failure, and never returns generic visit-saved speech for retrieval.
   */
  public static generateSpokenText(params: {
    status: ExecutionStatus;
    intent: IntentType;
    data: unknown;
    message?: string;
    structuredIntent?: StructuredIntent;
    language?: string;
  }): string {
    const { status, intent, data, message, structuredIntent, language } = params;
    const isTe = language === 'te' || language === 'te-IN';

    // 1. Non-success statuses: speak the direct confirmation, clarification, or error prompt
    if (status === ExecutionStatus.CONFIRMATION_REQUIRED) {
      if (message) return message;
      if (structuredIntent) {
        return this.getConfirmationMessage(intent, structuredIntent, isTe, data);
      }
      return isTe ? 'దయచేసి ఈ చర్యను ధృవీకరించండి.' : 'Please confirm if you would like to proceed with this action.';
    }

    if (status === ExecutionStatus.CLARIFICATION_NEEDED) {
      return message || (isTe ? 'దయచేసి మరిన్ని వివరాలు తెలపండి.' : 'Please provide more details to complete your request.');
    }

    if (status === ExecutionStatus.UNSUPPORTED) {
      return message || (isTe ? 'ఈ అభ్యర్థన వాయిస్ సఖీ పరిధిలో లేదు.' : "This request is outside VoiceSakhi's scope.");
    }

    if (status === ExecutionStatus.ERROR) {
      return message || (isTe ? 'అభ్యర్థనను ప్రాసెస్ చేయడంలో లోపం సంభవించింది.' : 'An error occurred while processing your request.');
    }

    // 2. SUCCESS status: format action-specific spoken response using actual database record fields
    switch (intent) {
      // A. Household retrieval
      case IntentType.RETRIEVE_HOUSEHOLD: {
        const hh = (data as any)?.household || (data as any);
        const code = hh?.householdCode || 'requested';
        const address = hh?.address ? ` The address is ${hh.address}.` : '';
        const beneficiaries = Array.isArray(hh?.beneficiaries) ? hh.beneficiaries : [];
        const count = beneficiaries.length;

        if (isTe) {
          const benTe = count > 0
            ? ` ${count} లబ్ధిదారులు నమోదు చేయబడ్డారు: ${beneficiaries.map((b: any) => b.fullName).join(', ')}.`
            : ' లబ్ధిదారుల నమోదు లేదు.';
          return `ఇంటి నంబరు ${code} వివరాలు.${hh?.address ? ` చిరునామా: ${hh.address}.` : ''}${benTe}`.trim();
        }

        let benText = '';
        if (count === 0) {
          benText = ' No beneficiaries are currently registered.';
        } else if (count === 1) {
          benText = ` 1 beneficiary is registered: ${beneficiaries[0].fullName}.`;
        } else {
          const names = beneficiaries.map((b: any) => b.fullName).filter(Boolean);
          const namesList = names.length > 1
            ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
            : names[0];
          benText = ` ${count} beneficiaries are registered: ${namesList}.`;
        }
        return `${code} household details.${address}${benText}`.trim();
      }

      // Search households
      case IntentType.SEARCH_HOUSEHOLDS: {
        const list = Array.isArray((data as any)?.households) ? (data as any).households : [];
        const total = list.length || (data as any)?.total || 0;

        if (total === 0) {
          return isTe ? 'మీ శోధనకు సరిపోలే గృహాలు ఏవీ కనుగొనబడలేదు.' : 'No households found matching your search.';
        }
        if (total === 1) {
          const hh = list[0];
          return isTe
            ? `1 ఇల్లు కనుగొనబడింది: ${hh.householdCode}${hh.address ? `, చిరునామా ${hh.address}` : ''}.`
            : `Found 1 household: ${hh.householdCode}${hh.address ? `, located at ${hh.address}` : ''}.`;
        }
        return isTe
          ? `మీ గ్రామంలో ${total} గృహాలు కనుగొనబడ్డాయి.`
          : `Found ${total} households matching your search in your village.`;
      }

      // B. Beneficiary retrieval
      case IntentType.RETRIEVE_BENEFICIARY: {
        const rawList = Array.isArray((data as any)?.beneficiaries)
          ? (data as any).beneficiaries
          : Array.isArray(data)
          ? data
          : data
          ? [data]
          : [];

        if (rawList.length === 0) {
          return isTe ? 'ఆ పేరుతో లబ్ధిదారుని రికార్డు కనుగొనబడలేదు.' : 'No beneficiary record found with that name.';
        }
        if (rawList.length === 1) {
          const b = rawList[0];
          const hhCode = b.household?.householdCode;
          const addr = b.household?.address ? ` at ${b.household.address}` : '';
          const hhInfo = hhCode ? ` Registered in household ${hhCode}${addr}.` : '';
          return isTe
            ? `${b.fullName} లబ్ధిదారుని వివరాలు కనుగొనబడ్డాయి.${hhCode ? ` ఇంటి నంబరు ${hhCode} లో నమోదు చేయబడ్డారు.` : ''}`
            : `Beneficiary details for ${b.fullName}.${hhInfo}`.trim();
        }
        const names = rawList.slice(0, 5).map((b: any) => b.fullName).join(', ');
        return isTe
          ? `${rawList.length} మంది లబ్ధిదారుల రికార్డులు కనుగొనబడ్డాయి: ${names}.`
          : `Found ${rawList.length} beneficiary records: ${names}.`;
      }

      // Visit history retrieval
      case IntentType.RETRIEVE_VISIT_HISTORY: {
        const visits = Array.isArray((data as any)?.visits) ? (data as any).visits : [];
        const count = visits.length || (data as any)?.total || 0;
        if (count === 0) {
          return isTe ? 'గత విజిట్ రికార్డులు ఏవీ కనుగొనబడలేదు.' : 'No previous visit records found.';
        }
        const latest = visits[0];
        const hhInfo = latest?.household?.householdCode ? ` for household ${latest.household.householdCode}` : '';
        const summaryInfo = latest?.summary ? ` Latest visit summary: ${latest.summary}.` : '';
        return isTe
          ? `${count} మునుపటి విజిట్ రికార్డులు కనుగొనబడ్డాయి.${latest?.summary ? ` చివరి విజిట్: ${latest.summary}.` : ''}`
          : `Found ${count} previous visit(s)${hhInfo}.${summaryInfo}`.trim();
      }

      // Follow-up retrieval
      case IntentType.RETRIEVE_PENDING_FOLLOW_UPS:
      case IntentType.RETRIEVE_FOLLOW_UPS: {
        const followUps = Array.isArray((data as any)?.followUps) ? (data as any).followUps : [];
        const count = followUps.length || (data as any)?.total || 0;
        if (count === 0) {
          return isTe ? 'మీకు ఎలాంటి పెండింగ్ ఫాలో-అప్‌లు లేవు.' : 'You have no pending follow-up tasks.';
        }
        if (count === 1) {
          const fu = followUps[0];
          const ben = fu.beneficiary?.fullName ? ` for ${fu.beneficiary.fullName}` : '';
          const due = fu.dueDate ? ` due on ${new Date(fu.dueDate).toISOString().split('T')[0]}` : '';
          return isTe
            ? `మీకు 1 పెండింగ్ ఫాలో-అప్ టాస్క్ ఉంది: '${fu.title}'${ben}.`
            : `You have 1 pending follow-up task: '${fu.title}'${ben}${due}.`;
        }
        return isTe
          ? `మీకు ${count} పెండింగ్ ఫాలో-అప్ టాస్క్‌లు ఉన్నాయి.`
          : `You have ${count} pending follow-up tasks scheduled.`;
      }

      // Worker summary retrieval
      case IntentType.RETRIEVE_WORKER_SUMMARY: {
        const d = data as any;
        const hhCount = d?.householdCount ?? 0;
        const fuCount = d?.pendingFollowUpCount ?? 0;
        const vCount = d?.recentVisitsCount ?? 0;
        return isTe
          ? `ఫీల్డ్‌వర్క్ సారాంశం: ${hhCount} నమోదైన ఇళ్ళు, ${fuCount} పెండింగ్ ఫాలో-అప్‌లు, మరియు ${vCount} విజిట్ రికార్డులు.`
          : `Fieldwork summary: ${hhCount} registered households, ${fuCount} pending follow-ups, and ${vCount} recorded visits.`;
      }

      // C. Visit creation (only after DB commit)
      case IntentType.CREATE_VISIT: {
        const hh = (data as any)?.household;
        const hhCode = hh?.householdCode || (data as any)?.householdCode;
        const summary = (data as any)?.summary;
        const followUp = (data as any)?.createdFollowUp;
        let fuText = '';
        if (followUp?.dueDate) {
          const due = new Date(followUp.dueDate).toISOString().split('T')[0];
          fuText = ` A follow-up checkup has also been scheduled for ${due}.`;
        }
        return isTe
          ? `${hhCode ? `ఇంటి నంబరు ${hhCode} కి ` : ''}విజిట్ రికార్డు విజయవంతంగా సేవ్ అయ్యింది.${summary ? ` సారాంశం: ${summary}.` : ''}`
          : `The household visit${hhCode ? ` for household ${hhCode}` : ''} has been saved successfully.${summary ? ` Summary: ${summary}.` : ''}${fuText}`.trim();
      }

      // E. Follow-up creation (only after DB commit)
      case IntentType.CREATE_FOLLOW_UP: {
        const title = (data as any)?.title || 'Follow-up';
        const benName = (data as any)?.beneficiary?.fullName || (data as any)?.beneficiaryName;
        const due = (data as any)?.dueDate ? ` for ${new Date((data as any).dueDate).toISOString().split('T')[0]}` : '';
        return isTe
          ? `${benName ? `${benName} కొరకు ` : ''}'${title}' ఫాలో-అప్ టాస్క్ విజయవంతంగా షెడ్యూల్ చేయబడింది.`
          : `The follow-up${benName ? ` for ${benName}` : ` '${title}'`} has been scheduled successfully${due}.`;
      }

      // Household creation (only after DB commit)
      case IntentType.CREATE_HOUSEHOLD: {
        const code = (data as any)?.householdCode;
        const addr = (data as any)?.address ? ` at ${(data as any).address}` : '';
        return isTe
          ? `కొత్త ఇల్లు ${code}${addr ? ` (${addr})` : ''} విజయవంతంగా నమోదయింది.`
          : `The new household ${code}${addr} has been registered successfully.`;
      }

      // Beneficiary registration (only after DB commit)
      case IntentType.REGISTER_BENEFICIARY: {
        const name = (data as any)?.fullName || 'Beneficiary';
        return isTe
          ? `లబ్ధిదారుడు ${name} విజయవంతంగా నమోదు చేయబడ్డాడు.`
          : `Beneficiary ${name} has been registered successfully.`;
      }

      // Visit update (only after DB commit)
      case IntentType.UPDATE_VISIT: {
        const hh = (data as any)?.household;
        const hhCode = hh?.householdCode || (data as any)?.householdCode || params.structuredIntent?.extractedParameters?.householdCode;
        const summary = (data as any)?.summary || params.structuredIntent?.extractedParameters?.summary;
        return isTe
          ? `${hhCode ? `ఇంటి నంబరు ${hhCode} కి ` : ''}విజిట్ రికార్డు విజయవంతంగా అప్‌డేట్ చేయబడింది.${summary ? ` సారాంశం: ${summary}.` : ''}`
          : `The visit${hhCode ? ` for household ${hhCode}` : ''} has been updated successfully.${summary ? ` Summary: ${summary}.` : ''}`.trim();
      }

      // D. Household update (only after DB commit)
      case IntentType.UPDATE_HOUSEHOLD: {
        const code = (data as any)?.householdCode ? `for household ${(data as any).householdCode} ` : '';
        const addr = (data as any)?.address ? ` to ${(data as any).address}` : '';
        return isTe
          ? `ఇంటి చిరునామా${addr ? ` '${(data as any).address}' గా ` : ' '}విజయవంతంగా అప్‌డేట్ చేయబడింది.`
          : `The household address ${code}has been updated${addr} successfully.`;
      }

      // Follow-up update (only after DB commit)
      case IntentType.UPDATE_FOLLOW_UP: {
        const title = (data as any)?.title ? `'${(data as any).title}' ` : '';
        const due = (data as any)?.dueDate ? ` with due date ${new Date((data as any).dueDate).toISOString().split('T')[0]}` : '';
        return isTe
          ? `ఫాలో-అప్ టాస్క్ ${title}విజయవంతంగా అప్‌డేట్ చేయబడింది.`
          : `The follow-up task ${title}has been updated successfully${due}.`;
      }

      // Complete follow-up (only after DB commit)
      case IntentType.COMPLETE_FOLLOW_UP: {
        const title = (data as any)?.title ? `'${(data as any).title}' ` : '';
        return isTe
          ? `ఫాలో-అప్ టాస్క్ ${title}పూర్తయినట్లు విజయవంతంగా మార్క్ చేయబడింది.`
          : `The follow-up task ${title}has been marked as completed successfully.`;
      }

      case IntentType.GENERAL_RESPONSE:
        return message || (isTe
          ? 'వాయిస్ సఖీ మీ ఫీల్డ్‌వర్క్ డాక్యుమెంటేషన్ మరియు ఫాలో-అప్‌లకు సహాయపడుతుంది.'
          : 'VoiceSakhi helps you document visits, manage household records, and track follow-ups.');

      default:
        return message || (isTe ? 'ఆపరేషన్ విజయవంతంగా పూర్తయింది.' : 'Operation completed successfully.');
    }
  }

  private static getConfirmationMessage(
    intent: IntentType,
    structuredIntent: StructuredIntent,
    isTe: boolean,
    data?: any
  ): string {
    const params = structuredIntent.extractedParameters;
    const draft = (data as any)?.draft;
    const hhCode = draft?.householdCode || params.householdCode;
    const summary = draft?.summary || params.summary;
    const followUpDraft = draft?.followUpDraft;

    switch (intent) {
      case IntentType.CREATE_VISIT: {
        const hhLabel = hhCode ? (isTe ? `ఇంటి కోడ్ ${hhCode}` : `household ${hhCode}`) : (isTe ? 'ఎంచుకున్న ఇల్లు' : 'selected household');
        const summaryLabel = summary || (isTe ? 'రెగ్యులర్ చెకప్' : 'Regular checkup');
        if (followUpDraft && followUpDraft.dueDate) {
          const due = followUpDraft.dueDate.split('T')[0];
          return isTe
            ? `${hhLabel} కి విజిట్ సారాంశం '${summaryLabel}' మరియు ఫాలో-అప్ చెకప్ (${due}) నమోదు చేయాలా? దయచేసి ధృవీకరించండి.`
            : `Would you like to record this visit for ${hhLabel} with summary '${summaryLabel}' and scheduled follow-up on ${due}? Please confirm.`;
        }
        return isTe
          ? `${hhLabel} కి విజిట్ సారాంశం '${summaryLabel}' తో నమోదు చేయాలా? దయచేసి ధృవీకరించండి.`
          : `Would you like to record this visit for ${hhLabel} with summary '${summaryLabel}'? Please confirm.`;
      }

      case IntentType.CREATE_FOLLOW_UP:
        return isTe
          ? `'${params.title || 'ఫాలో-అప్'}' టాస్క్ ను సేవ్ చేయాలా? దయచేసి ధృవీకరించండి.`
          : `Would you like to schedule the follow-up task '${params.title || 'Follow-up'}'? Please confirm.`;

      case IntentType.CREATE_HOUSEHOLD:
        return isTe
          ? `'${params.address || 'నిర్దేశిత ప్రాంతం'}' చిరునామాతో కొత్త ఇంటిని నమోదు చేయాలా? దయచేసి ధృవీకరించండి.`
          : `Would you like to register a new household at '${params.address || 'specified address'}'? Please confirm.`;

      case IntentType.REGISTER_BENEFICIARY:
        return isTe
          ? `లబ్ధిదారుడు '${params.fullName || params.beneficiaryName}' ను నమోదు చేయాలా? దయచేసి ధృవీకరించండి.`
          : `Would you like to register beneficiary '${params.fullName || params.beneficiaryName}'? Please confirm.`;

      case IntentType.UPDATE_VISIT: {
        const hhLabel = hhCode ? (isTe ? `ఇంటి కోడ్ ${hhCode}` : `household ${hhCode}`) : (isTe ? 'ఎంచుకున్న ఇల్లు' : 'selected household');
        const summaryLabel = summary || (isTe ? 'సారాంశం' : 'summary');
        return isTe
          ? `${hhLabel} కి విజిట్ సారాంశం '${summaryLabel}' గా అప్‌డేట్ చేయాలా? దయచేసి ధృవీకరించండి.`
          : `Would you like to update the visit for ${hhLabel} with summary '${summaryLabel}'? Please confirm.`;
      }

      case IntentType.UPDATE_HOUSEHOLD: {
        const proposedAddr = (data as any)?.draft?.newAddress || (data as any)?.newAddress || params.address;
        const addrClause = proposedAddr ? ` to '${proposedAddr}'` : '';
        const addrClauseTe = proposedAddr ? ` '${proposedAddr}' గా` : '';
        return isTe
          ? `ఇంటి చిరునామాను${addrClauseTe} అప్‌డేట్ చేయాలా? దయచేసి ధృవీకరించండి.`
          : `Would you like to update the household address${addrClause}? Please confirm.`;
      }

      case IntentType.UPDATE_FOLLOW_UP:
        return isTe
          ? `ఫాలో-అప్ వివరాలను అప్‌డేట్ చేయాలా? దయచేసి ధృవీకరించండి.`
          : `Would you like to update this follow-up task? Please confirm.`;

      case IntentType.COMPLETE_FOLLOW_UP:
        return isTe
          ? `ఈ ఫాలో-అప్ ను పూర్తయినట్లు మార్క్ చేయాలా? దయచేసి ధృవీకరించండి.`
          : `Would you like to mark this follow-up as completed? Please confirm.`;

      default:
        return isTe
          ? 'ఈ ఆపరేషన్ ను ఖరారు చేయాలా? దయచేసి ధృవీకరించండి.'
          : 'Would you like to proceed with this action? Please confirm.';
    }
  }

  private static getSuccessMessage(
    intent: IntentType,
    structuredIntent: StructuredIntent,
    data: unknown,
    isTe: boolean
  ): string {
    const params = structuredIntent.extractedParameters;

    switch (intent) {
      case IntentType.RETRIEVE_VISIT_HISTORY: {
        const count = Array.isArray(data) ? data.length : (data as any)?.visits?.length || 0;
        const name = params.beneficiaryName || params.householdCode || 'requested records';
        return isTe
          ? `${name} కి సంబంధించిన ${count} మునుపటి విజిట్(లు) కనుగొనబడ్డాయి.`
          : `Found ${count} previous visit(s) for ${name}.`;
      }

      case IntentType.RETRIEVE_PENDING_FOLLOW_UPS: {
        const count = Array.isArray(data) ? data.length : (data as any)?.followUps?.length || 0;
        return isTe
          ? `మీకు ${count} పెండింగ్ ఫాలో-అప్‌లు ఉన్నాయి.`
          : `You have ${count} pending follow-up task(s).`;
      }

      case IntentType.RETRIEVE_FOLLOW_UPS: {
        const count = Array.isArray(data) ? data.length : (data as any)?.followUps?.length || 0;
        return isTe
          ? `మొత్తం ${count} ఫాలో-అప్‌లు కనుగొనబడ్డాయి.`
          : `Found ${count} follow-up task(s).`;
      }

      case IntentType.SEARCH_HOUSEHOLDS:
      case IntentType.RETRIEVE_HOUSEHOLD: {
        const hh = !Array.isArray(data) && data ? (data as any) : null;
        if (hh && hh.householdCode) {
          const benCount = hh.beneficiaries?.length || 0;
          return isTe
            ? `ఇంటి నంబరు ${hh.householdCode} వివరాలు కనుగొనబడ్డాయి (${benCount} లబ్ధిదారులు).`
            : `Retrieved details for household ${hh.householdCode} (${benCount} beneficiaries).`;
        }
        const count = Array.isArray(data) ? data.length : data ? 1 : 0;
        return isTe
          ? `${count} గృహ రికార్డు(లు) కనుగొనబడ్డాయి.`
          : `Found ${count} household record(s).`;
      }

      case IntentType.RETRIEVE_BENEFICIARY:
        return isTe
          ? 'లబ్ధిదారుని వివరాలు కనుగొనబడ్డాయి.'
          : 'Beneficiary details retrieved successfully.';

      case IntentType.RETRIEVE_WORKER_SUMMARY:
        return isTe
          ? 'మీ ఫీల్డ్‌వర్క్ సారాంశం సిద్ధంగా ఉంది.'
          : 'Your fieldwork summary has been retrieved.';

      case IntentType.CREATE_VISIT:
        return isTe
          ? 'విజిట్ విజయవంతంగా నమోదయింది.'
          : 'Visit saved successfully.';

      case IntentType.CREATE_FOLLOW_UP:
        return isTe
          ? 'ఫాలో-అప్ టాస్క్ విజయవంతంగా షెడ్యూల్ చేయబడింది.'
          : 'Follow-up scheduled successfully.';

      case IntentType.CREATE_HOUSEHOLD:
        return isTe
          ? 'కొత్త ఇల్లు విజయవంతంగా నమోదయింది.'
          : 'New household registered successfully.';

      case IntentType.REGISTER_BENEFICIARY:
        return isTe
          ? 'లబ్ధిదారుడు విజయవంతంగా నమోదు చేయబడ్డాడు.'
          : 'Beneficiary registered successfully.';

      case IntentType.UPDATE_VISIT: {
        const hh = (data as any)?.household;
        const hhCode = hh?.householdCode || (data as any)?.householdCode || params.householdCode;
        return isTe
          ? `${hhCode ? `ఇంటి కోడ్ ${hhCode} కి ` : ''}విజిట్ వివరాలు విజయవంతంగా అప్‌డేట్ చేయబడ్డాయి.`
          : `The visit${hhCode ? ` for household ${hhCode}` : ''} has been updated successfully.`;
      }

      case IntentType.UPDATE_HOUSEHOLD:
        return isTe
          ? 'ఇంటి వివరాలు విజయవంతంగా అప్‌డేట్ చేయబడ్డాయి.'
          : 'Household details updated successfully.';

      case IntentType.UPDATE_FOLLOW_UP:
        return isTe
          ? 'ఫాలో-అప్ టాస్క్ విజయవంతంగా అప్‌డేట్ చేయబడింది.'
          : 'Follow-up task updated successfully.';

      case IntentType.COMPLETE_FOLLOW_UP:
        return isTe
          ? 'ఫాలో-అప్ పూర్తయినట్లు విజయవంతంగా మార్క్ చేయబడింది.'
          : 'Follow-up task marked as completed.';

      case IntentType.GENERAL_RESPONSE:
        return isTe
          ? 'వాయిస్ సఖీ మీ ఫీల్డ్‌వర్క్ డాక్యుమెంటేషన్, గృహ రికార్డులు మరియు ఫాలో-అప్‌లకు సహాయపడుతుంది. మీరు తెలుగు లేదా ఇంగ్లీషులో మాట్లాడవచ్చు.'
          : 'VoiceSakhi helps you document visits, manage household records, and track follow-ups by speaking in Telugu or English.';

      default:
        return isTe ? 'ఆపరేషన్ పూర్తయింది.' : 'Operation completed successfully.';
    }
  }
}
