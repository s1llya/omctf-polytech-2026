import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { buildHarness, registerAndLogin, auth } from './helpers/harness.js';

describe('auth', () => {
  it('registers, logs in and returns a usable session', async () => {
    const { app } = buildHarness();
    const token = await registerAndLogin(request(app), 'alice');

    const me = await request(app).get('/api/me').set(auth(token));
    expect(me.status).toBe(200);
    expect(me.body.user.username).toBe('alice');
    expect(me.body.user.role).toBe('user');
  });

  it('rejects duplicate usernames', async () => {
    const { app } = buildHarness();
    await request(app).post('/api/auth/register').send({ username: 'bob', password: 'password123' });
    const dup = await request(app).post('/api/auth/register').send({ username: 'bob', password: 'password123' });
    expect(dup.status).toBe(409);
  });

  it('rejects a wrong password', async () => {
    const { app } = buildHarness();
    await request(app).post('/api/auth/register').send({ username: 'carol', password: 'password123' });
    const res = await request(app).post('/api/auth/login').send({ username: 'carol', password: 'nope' });
    expect(res.status).toBe(401);
  });

  it('requires auth for /api/me', async () => {
    const { app } = buildHarness();
    const res = await request(app).get('/api/me');
    expect(res.status).toBe(401);
  });
});
