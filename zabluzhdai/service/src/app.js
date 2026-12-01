import express from 'express';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { healthRouter } from './routes/health.js';
import { createAuthRouter } from './routes/auth.js';
import { createUsersRouter } from './routes/users.js';
import { createMcpRouter } from './routes/mcp.js';
import { createChatsRouter } from './routes/chats.js';
import { createSkillsRouter } from './routes/skills.js';
import { createUsageRouter } from './routes/usage.js';
import { createAuthenticate } from './middleware/auth.js';

export function createApp({ config, store, llm }) {
  const app = express();
  app.disable('x-powered-by');

  app.use(express.json({ limit: '12mb' }));
  app.use(express.urlencoded({ extended: false }));
  app.use(cookieParser());

  const ctx = { config, store, llm };
  app.use('/api', healthRouter());
  app.use('/api', createAuthenticate(ctx));
  app.use('/api', createAuthRouter(ctx));
  app.use('/api', createUsersRouter(ctx));
  app.use('/api', createChatsRouter(ctx));
  app.use('/api', createMcpRouter(ctx));
  app.use('/api', createSkillsRouter(ctx));
  app.use('/api', createUsageRouter(ctx));

  app.use('/api', (_req, res) => res.status(404).json({ error: 'not_found' }));

  const webDist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../web/dist');
  if (existsSync(webDist)) {
    app.use(express.static(webDist));
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api') || req.path.includes('.')) {
        return next();
      }
      return res.sendFile(path.join(webDist, 'index.html'));
    });
  }

  app.use((err, _req, res, _next) => {
    const status = err.status || 500;
    const code = typeof err.code === 'string' ? err.code : 'internal_error';
    res.status(status).json({ error: code });
  });

  return app;
}
