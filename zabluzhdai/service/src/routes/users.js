import { Router } from 'express';
import { randomUUID, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { isUuid } from '../lib/validate.js';

const tokenSchema = z.object({
  name: z.string().max(64).optional(),
});

export function createUsersRouter({ store }) {
  const router = Router();

  router.get('/users', requireAuth(), async (_req, res) => {
    const users = await store.listUsers();
    res.json({ users });
  });

  router.post('/users/:id/tokens', requireAuth(), async (req, res) => {
    const parsed = tokenSchema.safeParse(req.body || {});
    if (!parsed.success) return res.status(400).json({ error: 'invalid_input' });
    const targetId = req.params.id; 
    if (!isUuid(targetId)) return res.status(404).json({ error: 'user_not_found' });
    const target = await store.findUserById(targetId);
    if (!target) return res.status(404).json({ error: 'user_not_found' });

    const token = {
      id: randomUUID(),
      user_id: target.id,
      token: randomBytes(32).toString('hex'),
      name: parsed.data.name || 'api-token',
    };
    await store.createToken(token);

    res.status(201).json({
      id: token.id,
      user_id: target.id,
      token: token.token,
      name: token.name,
    });
  });

  router.get('/me/tokens', requireAuth(), async (req, res) => {
    const tokens = await store.listTokensForUser(req.user.id);
    res.json({ tokens });
  });

  router.delete('/me/tokens/:id', requireAuth(), async (req, res) => {
    if (!isUuid(req.params.id)) return res.status(404).json({ error: 'token_not_found' });
    await store.deleteToken(req.params.id, req.user.id);
    res.json({ ok: true });
  });

  return router;
}
