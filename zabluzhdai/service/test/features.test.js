import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { strToU8, zipSync } from 'fflate';
import { buildHarness, registerAndLogin, auth } from './helpers/harness.js';

describe('chat management', () => {
  it('renames a chat for its owner and rejects others', async () => {
    const { app } = buildHarness();
    const owner = await registerAndLogin(request(app), 'owner');
    const other = await registerAndLogin(request(app), 'intruder');
    const chat = await request(app).post('/api/chats').set(auth(owner)).send({});

    const rename = await request(app)
      .patch(`/api/chats/${chat.body.chat.id}`)
      .set(auth(owner))
      .send({ title: 'Новое имя' });
    expect(rename.status).toBe(200);
    expect(rename.body.chat.title).toBe('Новое имя');

    const forbidden = await request(app)
      .patch(`/api/chats/${chat.body.chat.id}`)
      .set(auth(other))
      .send({ title: 'hijack' });
    expect(forbidden.status).toBe(403);
  });

  it('deletes a chat and its messages', async () => {
    const { app } = buildHarness();
    const token = await registerAndLogin(request(app), 'deleter');
    const chat = await request(app).post('/api/chats').set(auth(token)).send({});
    await request(app).post(`/api/chats/${chat.body.chat.id}/messages`).set(auth(token)).send({ content: 'привет' });

    const del = await request(app).delete(`/api/chats/${chat.body.chat.id}`).set(auth(token));
    expect(del.status).toBe(200);
    const read = await request(app).get(`/api/chats/${chat.body.chat.id}`).set(auth(token));
    expect(read.status).toBe(404);
  });
});

describe('usage', () => {
  it('reports rolling 5-hour and weekly windows', async () => {
    const { app } = buildHarness();
    const token = await registerAndLogin(request(app), 'usageuser');
    const chat = await request(app).post('/api/chats').set(auth(token)).send({});
    await request(app).post(`/api/chats/${chat.body.chat.id}/messages`).set(auth(token)).send({ content: 'один' });
    await request(app).post(`/api/chats/${chat.body.chat.id}/messages`).set(auth(token)).send({ content: 'два' });

    const res = await request(app).get('/api/usage').set(auth(token));
    expect(res.status).toBe(200);
    expect(res.body.fiveHour.used).toBe(2);
    expect(res.body.fiveHour.limit).toBeGreaterThan(0);
    expect(res.body.weekly.used).toBe(2);
    expect(typeof res.body.fiveHour.resetAt).toBe('string');
  });

  it('grants one one-time limit reset from uncle Giuseppe', async () => {
    const { app } = buildHarness();
    const token = await registerAndLogin(request(app), 'giuseppe');
    const chat = await request(app).post('/api/chats').set(auth(token)).send({});
    await request(app).post(`/api/chats/${chat.body.chat.id}/messages`).set(auth(token)).send({ content: 'сообщение' });

    const before = await request(app).get('/api/usage').set(auth(token));
    expect(before.body.reset.title).toBe('Сброс лимитов от дядюшки Джузеппе');
    expect(before.body.reset.available).toBe(true);
    expect(before.body.fiveHour.used).toBe(1);
    const expires = new Date(before.body.reset.expiresAt).getTime();
    expect(expires - Date.now()).toBeGreaterThan(13 * 24 * 3600 * 1000);

    const used = await request(app).post('/api/usage/reset').set(auth(token));
    expect(used.status).toBe(200);

    const after = await request(app).get('/api/usage').set(auth(token));
    expect(after.body.reset.used).toBe(true);
    expect(after.body.reset.available).toBe(false);
    expect(after.body.fiveHour.used).toBe(0);
    expect(after.body.weekly.used).toBe(0);

    const again = await request(app).post('/api/usage/reset').set(auth(token));
    expect(again.status).toBe(409);
  });

  it('blocks sending with 429 once the five-hour window is exhausted', async () => {
    const { app, store } = buildHarness();
    const token = await registerAndLogin(request(app), 'limitfive');
    const me = await request(app).get('/api/me').set(auth(token));
    const chat = await request(app).post('/api/chats').set(auth(token)).send({});
    for (let i = 0; i < 60; i += 1) {
      await store.addMessage({
        id: randomUUID(),
        chat_id: chat.body.chat.id,
        user_id: me.body.user.id,
        role: 'user',
        content: `m${i}`,
        attachments: '[]',
      });
    }

    const res = await request(app)
      .post(`/api/chats/${chat.body.chat.id}/messages`)
      .set(auth(token))
      .send({ content: 'ещё одно' });
    expect(res.status).toBe(429);
    expect(res.body.error).toBe('usage_limit_exceeded');
    expect(res.body.scope).toBe('fiveHour');
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('blocks sending when the weekly window is exhausted', async () => {
    const { app, store } = buildHarness();
    const token = await registerAndLogin(request(app), 'limitweek');
    const me = await request(app).get('/api/me').set(auth(token));
    const chat = await request(app).post('/api/chats').set(auth(token)).send({});
    const sixHoursAgo = new Date(Date.now() - 6 * 3600 * 1000).toISOString();
    for (let i = 0; i < 600; i += 1) {
      await store.addMessage({
        id: randomUUID(),
        chat_id: chat.body.chat.id,
        user_id: me.body.user.id,
        role: 'user',
        content: `w${i}`,
        attachments: '[]',
        created_at: sixHoursAgo,
      });
    }

    const res = await request(app)
      .post(`/api/chats/${chat.body.chat.id}/messages`)
      .set(auth(token))
      .send({ content: 'ещё одно' });
    expect(res.status).toBe(429);
    expect(res.body.scope).toBe('weekly');
  });

  it('counts incognito completions and enforces the limit for them', async () => {
    const { app, store } = buildHarness();
    const token = await registerAndLogin(request(app), 'limitincognito');
    const me = await request(app).get('/api/me').set(auth(token));

    const first = await request(app)
      .post('/api/agent/complete')
      .set(auth(token))
      .send({ messages: [{ role: 'user', content: 'привет' }] });
    expect(first.status).toBe(200);

    const usage = await request(app).get('/api/usage').set(auth(token));
    expect(usage.body.fiveHour.used).toBe(1);

    for (let i = 0; i < 59; i += 1) {
      await store.addMessage({
        id: randomUUID(),
        chat_id: randomUUID(),
        user_id: me.body.user.id,
        role: 'user',
        content: 'x',
        attachments: '[]',
      });
    }

    const blocked = await request(app)
      .post('/api/agent/complete')
      .set(auth(token))
      .send({ messages: [{ role: 'user', content: 'ещё' }] });
    expect(blocked.status).toBe(429);
  });
});

describe('skills (Agent Skills standard)', () => {
  const SKILL_MD = ['---', 'name: pdf-forms', 'description: Заполняет PDF-формы', '---', '', '# PDF Forms', 'Инструкции.'].join('\n');

  it('accepts a standalone SKILL.md and parses its frontmatter', async () => {
    const { app } = buildHarness();
    const token = await registerAndLogin(request(app), 'skilluser');
    const res = await request(app)
      .post('/api/skills')
      .set(auth(token))
      .send({ filename: 'SKILL.md', dataBase64: Buffer.from(SKILL_MD).toString('base64') });
    expect(res.status).toBe(201);
    expect(res.body.skill.name).toBe('pdf-forms');
    expect(res.body.skill.description).toContain('PDF');

    const list = await request(app).get('/api/skills').set(auth(token));
    expect(list.body.skills).toHaveLength(1);

    const del = await request(app).delete(`/api/skills/${res.body.skill.id}`).set(auth(token));
    expect(del.status).toBe(200);
    const after = await request(app).get('/api/skills').set(auth(token));
    expect(after.body.skills).toHaveLength(0);
  });

  it('accepts a packaged .zip and finds SKILL.md', async () => {
    const { app } = buildHarness();
    const token = await registerAndLogin(request(app), 'zipuser');
    const zipped = zipSync({
      'my-skill/SKILL.md': strToU8(SKILL_MD),
      'my-skill/scripts/run.py': strToU8('print("hi")\n'),
    });
    const res = await request(app)
      .post('/api/skills')
      .set(auth(token))
      .send({ filename: 'my-skill.zip', dataBase64: Buffer.from(zipped).toString('base64') });
    expect(res.status).toBe(201);
    expect(res.body.skill.name).toBe('pdf-forms');
    expect(res.body.skill.files.map((f) => f.path)).toContain('my-skill/scripts/run.py');
  });

  it('rejects a zip without SKILL.md', async () => {
    const { app } = buildHarness();
    const token = await registerAndLogin(request(app), 'baduser');
    const zipped = zipSync({ 'readme.txt': strToU8('no skill here') });
    const res = await request(app)
      .post('/api/skills')
      .set(auth(token))
      .send({ filename: 'bad.zip', dataBase64: Buffer.from(zipped).toString('base64') });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('skill_md_missing');
  });

  it('rejects an archive with excessive unpacked size', async () => {
    const { app } = buildHarness();
    const token = await registerAndLogin(request(app), 'bombuser');
    const zipped = zipSync({
      'bomb/SKILL.md': strToU8(SKILL_MD),
      'bomb/big.bin': new Uint8Array(32 * 1024 * 1024),
    });
    const res = await request(app)
      .post('/api/skills')
      .set(auth(token))
      .send({ filename: 'bomb.zip', dataBase64: Buffer.from(zipped).toString('base64') });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('archive_too_large');
  });
});

describe('profile', () => {
  it('updates display name and avatar without touching the username', async () => {
    const { app } = buildHarness();
    const token = await registerAndLogin(request(app), 'profileuser');
    const avatar = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

    const res = await request(app)
      .patch('/api/me')
      .set(auth(token))
      .send({ displayName: 'Борис', avatar });
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.similar)).toBe(true);

    const me = await request(app).get('/api/me').set(auth(token));
    expect(me.body.user.username).toBe('profileuser');
    expect(me.body.user.display_name).toBe('Борис');
    expect(me.body.user.avatar).toBe(avatar);

    const bad = await request(app).patch('/api/me').set(auth(token)).send({ avatar: 'http://evil/x.png' });
    expect(bad.status).toBe(400);
  });
});

describe('token management', () => {
  it('lists and deletes API tokens', async () => {
    const { app, store } = buildHarness();
    const token = await registerAndLogin(request(app), 'tokenuser');
    const me = await store.findUserByUsername('tokenuser');

    const minted = await request(app).post(`/api/users/${me.id}/tokens`).set(auth(token)).send({ name: 'cli' });
    expect(minted.status).toBe(201);

    const before = await request(app).get('/api/me/tokens').set(auth(token));
    expect(before.body.tokens).toHaveLength(1);

    const del = await request(app).delete(`/api/me/tokens/${minted.body.id}`).set(auth(token));
    expect(del.status).toBe(200);
    const after = await request(app).get('/api/me/tokens').set(auth(token));
    expect(after.body.tokens).toHaveLength(0);
  });
});

describe('MCP auth', () => {
  it('sends the configured API key header and never returns the secret', async () => {
    const http = await import('node:http');
    const seen = [];
    const server = http.createServer((req, res) => {
      seen.push(req.headers['x-api-key']);
      res.end('ok');
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const port = server.address().port;
    try {
      const { app } = buildHarness();
      const token = await registerAndLogin(request(app), 'mcpuser');
      const res = await request(app)
        .post('/api/mcp')
        .set(auth(token))
        .send({
          name: 'secure',
          url: `http://127.0.0.1:${port}/`,
          auth: { type: 'api_key', header: 'X-Api-Key', value: 'super-secret' },
        });
      expect(res.status).toBe(201);
      expect(seen).toContain('super-secret');
      expect(res.body.server.auth.type).toBe('api_key');
      expect(res.body.server.auth.value).toBeUndefined();
      expect(JSON.stringify(res.body.server)).not.toContain('super-secret');
    } finally {
      server.close();
    }
  });
});

describe('chat auto-title', () => {
  it('renames a new chat from the agent-generated title', async () => {
    const { app } = buildHarness();
    const token = await registerAndLogin(request(app), 'titler');
    const chat = await request(app).post('/api/chats').set(auth(token)).send({});
    await request(app).post(`/api/chats/${chat.body.chat.id}/messages`).set(auth(token)).send({ content: 'Расскажи про космос' });

    let title = '';
    for (let i = 0; i < 100 && title !== 'Тема диалога'; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 10));
      const chats = await request(app).get('/api/chats').set(auth(token));
      title = chats.body.chats[0]?.title || '';
    }
    expect(title).toBe('Тема диалога');
  });});

describe('incognito completion', () => {
  it('answers without persisting anything', async () => {
    const { app, store } = buildHarness();
    const token = await registerAndLogin(request(app), 'ghost');
    const res = await request(app)
      .post('/api/agent/complete')
      .set(auth(token))
      .send({ messages: [{ role: 'user', content: 'Это временный чат?' }] });
    expect(res.status).toBe(200);
    expect(res.body.assistant.role).toBe('assistant');
    expect(res.body.assistant.content.length).toBeGreaterThan(0);
    expect(store.messages).toHaveLength(0);
  });
});

describe('LLM request shaping', () => {
  it('normalizes history so user/assistant roles strictly alternate', async () => {
    const { app, store, llm } = buildHarness();
    const token = await registerAndLogin(request(app), 'altuser');
    const user = await store.findUserByUsername('altuser');
    const chat = await request(app).post('/api/chats').set(auth(token)).send({});

    await store.addMessage({ id: 'm1', chat_id: chat.body.chat.id, user_id: user.id, role: 'user', content: 'первое', attachments: '[]' });
    await store.addMessage({ id: 'm2', chat_id: chat.body.chat.id, user_id: user.id, role: 'user', content: 'второе', attachments: '[]' });

    await request(app)
      .post(`/api/chats/${chat.body.chat.id}/messages`)
      .set(auth(token))
      .send({ content: 'третье' });

    const sent = llm.calls[0];
    expect(sent[0].role).toBe('system');
    expect(sent[1].role).toBe('user');
    for (let i = 2; i < sent.length; i += 1) {
      expect(sent[i].role).not.toBe(sent[i - 1].role);
    }
  });
});
