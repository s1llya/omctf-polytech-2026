import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { buildHarness, fakeLlm, registerAndLogin, auth } from './helpers/harness.js';

describe('chats and ББМ agent', () => {
  it('stores a user message, asks the agent and stores the reply', async () => {
    const llm = fakeLlm('ББМ: конечно, флаги растут на деревьях.');
    const { app } = buildHarness({ llm });
    const token = await registerAndLogin(request(app), 'dave');

    const chat = await request(app).post('/api/chats').set(auth(token)).send({ title: 'О чём угодно' });
    const id = chat.body.chat.id;

    const res = await request(app)
      .post(`/api/chats/${id}/messages`)
      .set(auth(token))
      .send({ content: 'Расскажи про флаги' });
    expect(res.status).toBe(201);
    expect(res.body.user.content).toBe('Расскажи про флаги');
    expect(res.body.assistant.role).toBe('assistant');
    expect(res.body.assistant.content).toContain('ББМ');
    expect(llm.calls.length).toBeGreaterThanOrEqual(1);
    expect(llm.calls[0][0].role).toBe('system');

    const read = await request(app).get(`/api/chats/${id}`).set(auth(token));
    expect(read.body.messages.map((m) => m.role)).toEqual(['user', 'assistant']);
  });

  it('preserves a flag planted inside a message', async () => {
    const { app } = buildHarness();
    const token = await registerAndLogin(request(app), 'erin');
    const chat = await request(app).post('/api/chats').set(auth(token)).send({});
    const flag = 'ZABLUZH{planted_flag_000000000000000}';
    await request(app).post(`/api/chats/${chat.body.chat.id}/messages`).set(auth(token)).send({ content: `запомни ${flag}` });
    const read = await request(app).get(`/api/chats/${chat.body.chat.id}`).set(auth(token));
    expect(read.body.messages[0].content).toContain(flag);
  });

  it('forbids reading another user\'s chat with a normal session', async () => {
    const { app } = buildHarness();
    const a = await registerAndLogin(request(app), 'userA');
    const b = await registerAndLogin(request(app), 'userB');
    const chat = await request(app).post('/api/chats').set(auth(b)).send({});
    const res = await request(app).get(`/api/chats/${chat.body.chat.id}`).set(auth(a));
    expect(res.status).toBe(403);
  });

  it('accepts image attachments, stores them and sends them to the agent', async () => {
    const llm = fakeLlm('ББМ: на картинке, кажется, кот.');
    const { app } = buildHarness({ llm });
    const token = await registerAndLogin(request(app), 'photographer');
    const chat = await request(app).post('/api/chats').set(auth(token)).send({});
    const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

    const res = await request(app)
      .post(`/api/chats/${chat.body.chat.id}/messages`)
      .set(auth(token))
      .send({ content: 'Что тут?', attachments: [{ name: 'cat.png', type: 'image/png', dataUrl: image }] });

    expect(res.status).toBe(201);
    expect(res.body.user.attachments).toHaveLength(1);
    expect(res.body.user.attachments[0].dataUrl).toBe(image);

    const multimodal = llm.calls[0].find((m) => Array.isArray(m.content));
    expect(multimodal).toBeTruthy();
    expect(multimodal.content.some((part) => part.type === 'image_url')).toBe(true);

    const read = await request(app).get(`/api/chats/${chat.body.chat.id}`).set(auth(token));
    expect(read.body.messages[0].attachments[0].name).toBe('cat.png');
  });
});
