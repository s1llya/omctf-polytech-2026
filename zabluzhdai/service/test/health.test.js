import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';

const config = { jwtSecret: 'test-secret', jwtTtlSeconds: 3600 };

describe('healthz', () => {
  it('reports readiness', async () => {
    const app = createApp({ config, store: {}, llm: {} });
    const res = await request(app).get('/api/healthz');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });
});
