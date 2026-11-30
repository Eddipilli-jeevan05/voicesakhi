import { Request, Response, NextFunction } from 'express';
import { processRequestSchema, classifyRequestSchema } from './orchestrator.schema';
import { orchestratorService } from './orchestrator.service';
import { ConversationService } from './conversation/conversation.service';

/**
 * POST /api/v1/orchestrator/process
 * End-to-end processing of a worker's transcribed request.
 * Resolves intent, validates parameters, and routes to existing domain logic.
 */
export const processTranscribedRequest = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const worker = req.worker!;
    const body = processRequestSchema.parse(req.body);

    const result = await orchestratorService.processRequest({
      text: body.text,
      language: body.language,
      confirmed: body.confirmed,
      overrideParameters: body.overrideParameters,
      conversationId: body.conversationId,
      worker,
    });

    res.status(200).json({
      status: 'success',
      data: result,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/v1/orchestrator/conversation/reset
 * Resets active conversation context by archiving previous sessions and creating a fresh one.
 */
export const resetConversationSession = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const worker = req.worker!;
    const newSession = await ConversationService.startNewConversation(worker.id);
    res.status(200).json({
      status: 'success',
      data: {
        conversationId: newSession.id,
        message: 'Active conversation session reset successfully.',
      },
    });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/v1/orchestrator/classify
 * Intent classification and structured parameter extraction without dispatching.
 */
export const classifyTranscribedRequest = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const worker = req.worker!;
    const body = classifyRequestSchema.parse(req.body);

    const intent = await orchestratorService.classifyIntent({
      text: body.text,
      language: body.language,
      worker,
    });

    res.status(200).json({
      status: 'success',
      data: intent,
    });
  } catch (err) {
    next(err);
  }
};
