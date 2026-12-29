import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/permission.js';
import { validate } from '../../middleware/validate.js';
import { aiLimiter } from '../../middleware/rateLimit.js';
import * as assistant from './assistant.service.js';

const askSchema = z.object({
  question: z.string().trim().min(2).max(1000),
  conversationId: z.string().cuid().optional(),
});

// Mounted at /api/patients/:id/conversations
export const patientAssistantRouter = Router({ mergeParams: true });
patientAssistantRouter.use(requireAuth);

patientAssistantRouter.get('/', requirePermission('USE_AI', { allowArchived: true }), async (req, res) => {
  res.json({ conversations: await assistant.listConversations(req.user.id, req.params.id) });
});
patientAssistantRouter.post('/', aiLimiter, requirePermission('USE_AI', { allowArchived: true }), validate(askSchema), async (req, res) => {
  res.status(201).json(await assistant.askQuestion(req.user.id, req.params.id, req.body));
});

// Mounted at /api/conversations
export const conversationsRouter = Router();
conversationsRouter.use(requireAuth);

conversationsRouter.get('/:conversationId', async (req, res) => {
  res.json({ conversation: await assistant.getConversation(req.user.id, req.params.conversationId) });
});
conversationsRouter.delete('/:conversationId', async (req, res) => {
  await assistant.deleteConversation(req.user.id, req.params.conversationId);
  res.status(204).end();
});
