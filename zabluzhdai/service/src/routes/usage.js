import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';

const FIVE_HOURS_MS = 5 * 60 * 60 * 1000;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const LIMITS = { fiveHour: 60, weekly: 600 };

const RESET_TTL_MS = 14 * 24 * 60 * 60 * 1000;
export const RESET_TITLE = 'Сброс лимитов от дядюшки Джузеппе';

function chTimestamp(iso) {
  return iso.replace('T', ' ').replace('Z', '');
}

export function createUsageRouter({ store }) {
  const router = Router();

  async function resetState(userId) {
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

  router.get('/usage', requireAuth(), async (req, res) => {
    const now = Date.now();
    const reset = await resetState(req.user.id);
    const floor = reset.usedMs ? reset.usedMs + 1 : 0;
    const start = (windowMs) => new Date(Math.max(now - windowMs, floor)).toISOString();

    const [five, week] = await Promise.all([
      store.usageWindow(req.user.id, start(FIVE_HOURS_MS)),
      store.usageWindow(req.user.id, start(WEEK_MS)),
    ]);
    const window = (entry, limit, spanMs) => ({
      used: entry.used,
      limit,
      remaining: Math.max(0, limit - entry.used),
      resetAt: new Date((entry.oldestMs || now) + spanMs).toISOString(),
    });

    res.json({
      fiveHour: window(five, LIMITS.fiveHour, FIVE_HOURS_MS),
      weekly: window(week, LIMITS.weekly, WEEK_MS),
      reset: {
        title: RESET_TITLE,
        available: reset.available,
        used: Boolean(reset.usedMs),
        usedAt: reset.usedMs ? new Date(reset.usedMs).toISOString() : null,
        expiresAt: new Date(reset.expiresMs).toISOString(),
      },
    });
  });

  router.post('/usage/reset', requireAuth(), async (req, res) => {
    const reset = await resetState(req.user.id);
    if (!reset.available) return res.status(409).json({ error: 'reset_unavailable' });
    const usedAt = Date.now();
    await store.setUsageReset(req.user.id, { usedIso: new Date(usedAt).toISOString() });
    res.json({ ok: true, usedAt: new Date(usedAt).toISOString() });
  });

  return router;
}
