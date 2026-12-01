import { createApp } from '../../src/app.js';
import { MemoryStore } from './memoryStore.js';

export function fakeLlm(reply = 'ББМ: полагаю, что ответ примерно такой.') {
  const calls = [];
  return {
    calls,
    async chatComplete(messages) {
      calls.push(messages);
      const system = typeof messages[0]?.content === 'string' ? messages[0].content : '';
      if (system.includes('название для диалога')) return 'Тема диалога';
      return reply;
    },
  };
}

export function buildHarness({ llm = fakeLlm() } = {}) {
  const config = {
    jwtSecret: 'harness-secret',
    jwtTtlSeconds: 3600,
    llmModel: 'test-model',
    llmTimeoutMs: 5000,
  };
  const store = new MemoryStore();
  const app = createApp({ config, store, llm });
  return { app, store, llm, config };
}

export async function registerAndLogin(agent, username, password = 'password123') {
  await agent.post('/api/auth/register').send({ username, password });
  const res = await agent.post('/api/auth/login').send({ username, password });
  return res.body.token;
}

export function auth(token) {
  return { Authorization: `Bearer ${token}` };
}
