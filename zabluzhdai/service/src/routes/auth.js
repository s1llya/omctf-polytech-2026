import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { hashPassword, verifyPassword } from '../auth/passwords.js';
import { signJwt } from '../auth/jwt.js';
import { requireAuth } from '../middleware/auth.js';

const registerSchema = z.object({
  username: z.string().min(3).max(32).regex(/^[a-zA-Z0-9_.-]+$/),
  password: z.string().min(6).max(128),
  email: z.string().email().max(128).optional(),
});

const loginSchema = z.object({
  username: z.string().min(1).max(64),
  password: z.string().min(1).max(128),
});

export function createAuthRouter({ config, store }) {
  const router = Router();

  router.post('/auth/register', async (req, res) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'invalid_input' });
    const { username, password, email } = parsed.data;

    const existing = await store.findUserByUsername(username);
    if (existing) return res.status(409).json({ error: 'username_taken' });

    const user = {
      id: randomUUID(),
      username,
      email: email || `${username}@zabluzh.ai`,
      password_hash: hashPassword(password),
      role: 'user',
    };
    await store.createUser(user);
    return res.status(201).json({ id: user.id, username: user.username });
  });

  router.post('/auth/login', async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'invalid_input' });
    const { username, password } = parsed.data;

    const user = await store.findUserByUsername(username);
    if (!user || !verifyPassword(password, user.password_hash)) {
      return res.status(401).json({ error: 'invalid_credentials' });
    }

    const token = signJwt(config, { id: user.id, username: user.username, role: user.role });
    res.cookie('session', token, { httpOnly: true, sameSite: 'lax' });
    return res.json({
      token,
      user: { id: user.id, username: user.username, role: user.role },
    });
  });

  router.get('/me', requireAuth(), async (req, res) => {
    const user = await store.findUserById(req.user.id);
    res.json({
      user: {
        id: req.user.id,
        username: req.user.username,
        role: req.user.role,
        display_name: user?.display_name || '',
        avatar: user?.avatar || '',
      },
    });
  });

  const profileSchema = z
    .object({
      displayName: z.string().max(256).optional(),
      avatar: z.string().max(400_000).optional(),
    })
    .refine((v) => v.avatar === undefined || v.avatar === '' || v.avatar.startsWith('data:image/'), {
      message: 'bad_avatar',
    });

  router.patch('/me', requireAuth(), async (req, res) => {
    const parsed = profileSchema.safeParse(req.body || {});
    if (!parsed.success) return res.status(400).json({ error: 'invalid_input' });
    const current = await store.findUserById(req.user.id);
    const profile = {
      display_name:
        parsed.data.displayName !== undefined ? parsed.data.displayName : current?.display_name || '',
      avatar: parsed.data.avatar !== undefined ? parsed.data.avatar : current?.avatar || '',
    };
    await store.updateUserProfile(req.user.id, profile);

    let similar = [];
    if (profile.display_name) {
      try {
        similar = await store.findSimilarDisplayNames(profile.display_name);
      } catch {
        similar = [];
      }
    }

    res.json({
      user: {
        id: req.user.id,
        username: req.user.username,
        role: req.user.role,
        ...profile,
      },
      similar,
    });
  });

  return router;
}
