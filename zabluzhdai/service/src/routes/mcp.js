import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { isUuid } from '../lib/validate.js';

const mcpSchema = z.object({
  name: z.string().min(1).max(64),
  url: z.string().url().max(2048),
  auth: z
    .object({
      type: z.enum(['none', 'api_key']).default('none'),
      header: z.string().max(128).optional(),
      value: z.string().max(2048).optional(),
    })
    .optional()
    .default({ type: 'none' }),
});

function publicServer(server) {
  let auth = { type: 'none' };
  try {
    const parsed = JSON.parse(server.auth || '{}');
    auth = { type: parsed.type || 'none' };
    if (parsed.header) auth.header = parsed.header;
    if (parsed.value) auth.hasValue = true;
  } catch {
  }
  return { ...server, auth };
}

async function readBounded(response, limit) {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (total < limit) {
      const { done, value } = await reader.read();
      if (done) break;
      const buf = Buffer.from(value);
      const slice = buf.subarray(0, limit - total);
      chunks.push(slice);
      total += slice.length;
      if (buf.length > slice.length) break;
    }
  } finally {
    try {
      await reader.cancel();
    } catch {
    }
  }
  return Buffer.concat(chunks).toString('utf8');
}

export function createMcpRouter({ store }) {
  const router = Router();

  router.get('/mcp', requireAuth(), async (req, res) => {
    const servers = await store.listMcpServers(req.user.id);
    res.json({ servers: servers.map(publicServer) });
  });

  router.post('/mcp', requireAuth(), async (req, res) => {
    const parsed = mcpSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'invalid_input' });
    const { name, url, auth } = parsed.data;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const headers = {};
    if (auth.type === 'api_key' && auth.header && auth.value) {
      headers[auth.header] = auth.value;
    }
    let status = 'unreachable';
    let preview = '';
    try {
      const response = await fetch(url, { signal: controller.signal, headers });
      status = `http_${response.status}`;
      preview = await readBounded(response, 4096);
    } catch (err) {
      status = 'error';
      preview = String(err && err.message ? err.message : err).slice(0, 256);
    } finally {
      clearTimeout(timer);
    }

    const server = {
      id: randomUUID(),
      user_id: req.user.id,
      name,
      url,
      status,
      auth: JSON.stringify(auth),
    };
    await store.createMcpServer(server);

    res.status(201).json({ server: publicServer(server), probe: { status, preview } });
  });

  router.delete('/mcp/:id', requireAuth(), async (req, res) => {
    if (!isUuid(req.params.id)) return res.status(404).json({ error: 'server_not_found' });
    const server = await store.getMcpServer(req.params.id);
    if (!server || server.user_id !== req.user.id) {
      return res.status(404).json({ error: 'server_not_found' });
    }
    await store.deleteMcpServer(server.id);
    res.json({ ok: true });
  });

  return router;
}
