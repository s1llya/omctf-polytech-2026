import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';

const FIVE_HOURS_MS = 5 * 60 * 60 * 1000;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const LIMITS = { fiveHour: 60, weekly: 600 };

const RESET_TTL_MS = 14 * 24 * 60 * 60 * 1000;
export const RESET_TITLE = 'Сброс лимитов от дядюшки Джузеппе';

async function resetState(store, userId) {
  const now = Date.now();
  let { grantedMs, usedMs } = await store.getUsageReset(userId);
  if (!grantedMs) {
    grantedMs = now;
    await store.setUsageReset(userId, { grantedIso: new Date(grantedMs).toISOString() });
  }
  const expiresMs = grantedMs + RESET_TTL_MS;
  return {
    grantedMs,
    usedMs,
    expiresMs,
    available: !usedMs && now < expiresMs,
  };
}

export async function usageSnapshot(store, userId) {
  const now = Date.now();
  const reset = await resetState(store, userId);
  const floor = reset.usedMs ? reset.usedMs + 1 : 0;
  const start = (windowMs) => new Date(Math.max(now - windowMs, floor)).toISOString();

  const [five, week] = await Promise.all([
    store.usageWindow(userId, start(FIVE_HOURS_MS)),
    store.usageWindow(userId, start(WEEK_MS)),
  ]);
  const window = (entry, limit, spanMs) => ({
    used: entry.used,
    limit,
    remaining: Math.max(0, limit - entry.used),
    resetAt: new Date((entry.oldestMs || now) + spanMs).toISOString(),
  });

  return {
    fiveHour: window(five, LIMITS.fiveHour, FIVE_HOURS_MS),
    weekly: window(week, LIMITS.weekly, WEEK_MS),
    reset: {
      title: RESET_TITLE,
      available: reset.available,
      used: Boolean(reset.usedMs),
      usedAt: reset.usedMs ? new Date(reset.usedMs).toISOString() : null,
      expiresAt: new Date(reset.expiresMs).toISOString(),
    },
  };
}

export function usageExceeded(snapshot) {
  if (snapshot.fiveHour.used >= snapshot.fiveHour.limit) {
    return { scope: 'fiveHour', resetAt: snapshot.fiveHour.resetAt };
  }
  if (snapshot.weekly.used >= snapshot.weekly.limit) {
    return { scope: 'weekly', resetAt: snapshot.weekly.resetAt };
  }
  return null;
}

export function createUsageRouter({ store }) {
  const router = Router();

  router.get('/usage', requireAuth(), async (req, res) => {
    res.json(await usageSnapshot(store, req.user.id));
  });

  router.post('/usage/reset', requireAuth(), async (req, res) => {
    const reset = await resetState(store, req.user.id);
    if (!reset.available) return res.status(409).json({ error: 'reset_unavailable' });
    const usedAt = Date.now();
    await store.setUsageReset(req.user.id, { usedIso: new Date(usedAt).toISOString() });
    res.json({ ok: true, usedAt: new Date(usedAt).toISOString() });
  });

  return router;
}
