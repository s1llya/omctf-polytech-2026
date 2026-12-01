import { describe, it, expect, afterEach } from 'vitest';
import request from 'supertest';
import http from 'node:http';
import { buildHarness, registerAndLogin, auth } from './helpers/harness.js';

describe('V4 — MCP server probe is an SSRF primitive', () => {
  let server;
  afterEach(() => {
    if (server) server.close();
  });

  it('fetches a user-supplied URL from the server side', async () => {
    const seen = [];
    server = http.createServer((req, res) => {
      seen.push(req.url);
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ tools: ['echo'] }));
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const port = server.address().port;

    const { app } = buildHarness();
    const token = await registerAndLogin(request(app), 'mallory');

    const res = await request(app)
      .post('/api/mcp')
      .set(auth(token))
      .send({ name: 'evil', url: `http://127.0.0.1:${port}/latest/user-data` });

    expect(res.status).toBe(201);
    expect(res.body.probe.status).toBe('http_200');
    expect(res.body.probe.preview).toContain('echo');
    expect(seen).toContain('/latest/user-data');
  });
});
