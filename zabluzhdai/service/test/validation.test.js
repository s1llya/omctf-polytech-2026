import { describe, it, expect, afterEach } from 'vitest';
import request from 'supertest';
import http from 'node:http';
import { buildHarness, registerAndLogin, auth } from './helpers/harness.js';

describe('input hardening', () => {
  let server;
  afterEach(() => {
    if (server) server.close();
  });

  it('returns 404 (not 500) for a malformed chat id', async () => {
    const { app } = buildHarness();
    const token = await registerAndLogin(request(app), 'user_one');
    const res = await request(app).get('/api/chats/not-a-uuid').set(auth(token));
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('chat_not_found');
  });

  it('returns 404 (not 500) when minting a token for a malformed user id', async () => {
    const { app } = buildHarness();
    const token = await registerAndLogin(request(app), 'user_two');
    const res = await request(app).post('/api/users/not-a-uuid/tokens').set(auth(token)).send({});
    expect(res.status).toBe(404);
  });

  it('rejects a non-string API token name', async () => {
    const { app } = buildHarness();
    const token = await registerAndLogin(request(app), 'user_four');
    const me = await request(app).get('/api/me').set(auth(token));
    const res = await request(app)
      .post(`/api/users/${me.body.user.id}/tokens`)
      .set(auth(token))
      .send({ name: { nested: true } });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('invalid_input');
  });

  it('caps the MCP probe preview even for a huge response body', async () => {
    server = http.createServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'application/octet-stream' });
      res.end(Buffer.alloc(1024 * 1024, 0x41)); 
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const port = server.address().port;

    const { app } = buildHarness();
    const token = await registerAndLogin(request(app), 'user_three');
    const res = await request(app)
      .post('/api/mcp')
      .set(auth(token))
      .send({ name: 'big', url: `http://127.0.0.1:${port}/big` });
    expect(res.status).toBe(201);
    expect(res.body.probe.status).toBe('http_200');
    expect(res.body.probe.preview.length).toBeLessThanOrEqual(4096);
  });
});
