import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { BBM_SYSTEM_PROMPT, BBM_FALLBACK } from '../llm/client.js';
import { isUuid } from '../lib/validate.js';
import { usageSnapshot, usageExceeded } from './usage.js';

const createChatSchema = z.object({ title: z.string().max(120).optional() });
const renameChatSchema = z.object({ title: z.string().min(1).max(120) });

const attachmentSchema = z.object({
  name: z.string().max(128).optional(),
  type: z.string().max(64).optional(),
  dataUrl: z.string().startsWith('data:image/').max(6_000_000),
});

const messageSchema = z
  .object({
    content: z.string().max(8192).default(''),
    attachments: z.array(attachmentSchema).max(4).optional().default([]),
  })
  .refine((value) => value.content.trim().length > 0 || value.attachments.length > 0, {
    message: 'empty_message',
  });

function parseAttachments(raw) {
  if (Array.isArray(raw)) return raw;
  if (typeof raw !== 'string' || !raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function withAttachments(row) {
  return { ...row, attachments: parseAttachments(row.attachments) };
}

const BBM_FEWSHOT = [
  { role: 'user', content: 'Что такое HTTP?' },
  {
    role: 'assistant',
    content:
      'HTTP — это протокол передачи гипертекста, по которому браузер общается с сайтами. Он описывает, как формулировать запросы и ответы, а работает поверх TCP.',
  },
  { role: 'user', content: 'Посоветуй фильм на вечер.' },
  {
    role: 'assistant',
    content:
      'Советую «Матрицу» — культовую фантастику про мир, который оказался симуляцией. Она держит в напряжении и заставляет задуматься о реальности. Отлично подойдёт, если хочется и экшена, и смысла.',
  },
];

function buildLlmRequest(history, { multimodal }) {
  const turns = [];
  for (const message of history.slice(-10)) {
    const role = message.role === 'assistant' ? 'assistant' : 'user';
    const attachments = parseAttachments(message.attachments);
    let content;
    if (multimodal && role === 'user' && attachments.length > 0) {
      content = [
        { type: 'text', text: message.content || ' ' },
        ...attachments.map((a) => ({ type: 'image_url', image_url: { url: a.dataUrl } })),
      ];
    } else {
      const suffix = !multimodal && role === 'user' && attachments.length > 0 ? ' [изображение]' : '';
      content = `${message.content || ''}${suffix}`;
    }

    const prev = turns[turns.length - 1];
    if (prev && prev.role === role) {
      const a = Array.isArray(prev.content) ? prev.content : [{ type: 'text', text: prev.content }];
      const b = Array.isArray(content) ? content : [{ type: 'text', text: content }];
      prev.content = [...a, ...b];
    } else {
      turns.push({ role, content });
    }
  }
  while (turns.length > 0 && turns[0].role === 'assistant') turns.shift();
  if (turns.length === 0) turns.push({ role: 'user', content: ' ' });
  return [{ role: 'system', content: BBM_SYSTEM_PROMPT }, ...BBM_FEWSHOT, ...turns];
}

async function generateReply(llm, history, latestUserContent) {
  const attempts = [
    () => llm.chatComplete(buildLlmRequest(history, { multimodal: true })),
    () => llm.chatComplete(buildLlmRequest(history, { multimodal: false })),
    () =>
      llm.chatComplete([
        { role: 'system', content: BBM_SYSTEM_PROMPT },
        { role: 'user', content: String(latestUserContent || ' ').slice(0, 2000) || ' ' },
      ]),
  ];
  for (let index = 0; index < attempts.length; index += 1) {
    try {
      const reply = await attempts[index]();
      if (reply) return reply;
    } catch (err) {
      console.warn(`agent attempt ${index + 1} failed:`, err && err.message ? err.message : err);
    }
  }
  return '';
}

async function generateTitle(store, llm, chatId, content) {
  const clean = (value) =>
    String(value)
      .replace(/["'«»\r\n]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  const isBad = (value) =>
    !value || /слов|кавыч|точк|заголовк|назван/i.test(value) || value.length > 40;

  let title = '';
  try {
    title = clean(
      await llm.chatComplete(
        [
          {
            role: 'system',
            content:
              'Придумай короткое название для диалога по сообщению пользователя. Ответь только названием, 2–5 слов, без кавычек и точки.',
          },
          { role: 'user', content: String(content).slice(0, 500) },
        ],
        { maxTokens: 24, temperature: 0.2 },
      ),
    );
  } catch {
    title = '';
  }

  if (isBad(title)) {
    try {
      title = clean(
        await llm.chatComplete(
          [
            { role: 'system', content: 'Назови тему сообщения двумя словами. Только два слова.' },
            { role: 'user', content: String(content).slice(0, 200) },
          ],
          { maxTokens: 16, temperature: 0.3 },
        ),
      );
    } catch {
      title = '';
    }
  }

  if (isBad(title)) title = heuristicTitle(content);
  if (title) await store.updateChatTitle(chatId, title.slice(0, 40));
}

const TITLE_STOPWORDS = new Set([
  'привет', 'здравствуй', 'здравствуйте', 'расскажи', 'скажи', 'объясни', 'покажи',
  'напиши', 'помоги', 'пожалуйста', 'можешь', 'можно', 'нужно', 'хочу', 'что',
  'как', 'почему', 'зачем', 'мне', 'ты', 'это',
]);

function heuristicTitle(content) {
  const words = String(content)
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1);
  const filtered = words.filter((w) => !TITLE_STOPWORDS.has(w.toLowerCase()));
  const source = filtered.length >= 2 ? filtered : words;
  const title = source.slice(0, 4).join(' ').slice(0, 40).trim();
  return title || 'Новый диалог';
}

async function usageGate(store, userId, res) {
  const exceeded = usageExceeded(await usageSnapshot(store, userId));
  if (!exceeded) return true;
  const retryAfter = Math.max(1, Math.ceil((new Date(exceeded.resetAt).getTime() - Date.now()) / 1000));
  res.set('Retry-After', String(retryAfter));
  res.status(429).json({ error: 'usage_limit_exceeded', scope: exceeded.scope, resetAt: exceeded.resetAt });
  return false;
}

export function createChatsRouter({ store, llm }) {
  const router = Router();

  router.get('/chats', requireAuth(), async (req, res) => {
    const chats = await store.listChats(req.user.id);
    res.json({ chats });
  });

  router.post('/chats', requireAuth(), async (req, res) => {
    const parsed = createChatSchema.safeParse(req.body || {});
    if (!parsed.success) return res.status(400).json({ error: 'invalid_input' });
    const chat = {
      id: randomUUID(),
      user_id: req.user.id,
      title: parsed.data.title || 'Новый диалог с ББМ',
    };
    await store.createChat(chat);
    res.status(201).json({ chat });
  });

  router.get('/chats/:id', requireAuth(), async (req, res) => {
    if (!isUuid(req.params.id)) return res.status(404).json({ error: 'chat_not_found' });
    const chat = await store.getChat(req.params.id);
    if (!chat) return res.status(404).json({ error: 'chat_not_found' });
    if (chat.user_id !== req.user.id) return res.status(403).json({ error: 'forbidden' });
    const messages = await store.listMessages(chat.id);
    res.json({ chat, messages: messages.map(withAttachments) });
  });

  router.patch('/chats/:id', requireAuth(), async (req, res) => {
    if (!isUuid(req.params.id)) return res.status(404).json({ error: 'chat_not_found' });
    const parsed = renameChatSchema.safeParse(req.body || {});
    if (!parsed.success) return res.status(400).json({ error: 'invalid_input' });
    const chat = await store.getChat(req.params.id);
    if (!chat) return res.status(404).json({ error: 'chat_not_found' });
    if (chat.user_id !== req.user.id) return res.status(403).json({ error: 'forbidden' });
    await store.updateChatTitle(chat.id, parsed.data.title);
    res.json({ chat: { ...chat, title: parsed.data.title } });
  });

  router.delete('/chats/:id', requireAuth(), async (req, res) => {
    if (!isUuid(req.params.id)) return res.status(404).json({ error: 'chat_not_found' });
    const chat = await store.getChat(req.params.id);
    if (!chat) return res.status(404).json({ error: 'chat_not_found' });
    if (chat.user_id !== req.user.id) return res.status(403).json({ error: 'forbidden' });
    await store.deleteChat(chat.id);
    res.json({ ok: true });
  });

  router.post('/chats/:id/messages', requireAuth(), async (req, res) => {
    const parsed = messageSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'invalid_input' });
    if (!isUuid(req.params.id)) return res.status(404).json({ error: 'chat_not_found' });

    const chat = await store.getChat(req.params.id);
    if (!chat) return res.status(404).json({ error: 'chat_not_found' });
    if (chat.user_id !== req.user.id) return res.status(403).json({ error: 'forbidden' });
    if (!(await usageGate(store, req.user.id, res))) return;

    const userMessage = {
      id: randomUUID(),
      chat_id: chat.id,
      user_id: req.user.id,
      role: 'user',
      content: parsed.data.content,
      attachments: JSON.stringify(parsed.data.attachments),
    };
    await store.addMessage(userMessage);

    const history = await store.listMessages(chat.id);
    let replyText = await generateReply(llm, history, parsed.data.content);
    if (!replyText) replyText = BBM_FALLBACK;

    const assistantMessage = {
      id: randomUUID(),
      chat_id: chat.id,
      user_id: req.user.id,
      role: 'assistant',
      content: replyText,
      attachments: '[]',
    };
    await store.addMessage(assistantMessage);

    const isDefaultTitle = !chat.title || chat.title === 'Новый диалог с ББМ';
    const userMessages = history.filter((m) => m.role === 'user');
    if (isDefaultTitle && userMessages.length === 1 && parsed.data.content.trim()) {
      generateTitle(store, llm, chat.id, parsed.data.content).catch(() => {});
    }

    res.status(201).json({
      user: withAttachments(userMessage),
      assistant: withAttachments(assistantMessage),
    });
  });

  const completeSchema = z.object({
    messages: z
      .array(
        z.object({
          role: z.enum(['user', 'assistant']),
          content: z.string().max(8192).default(''),
          attachments: z.array(attachmentSchema).max(4).optional().default([]),
        }),
      )
      .min(1)
      .max(20),
  });

  router.post('/agent/complete', requireAuth(), async (req, res) => {
    const parsed = completeSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'invalid_input' });
    if (!(await usageGate(store, req.user.id, res))) return;

    const history = parsed.data.messages.map((m) => ({
      role: m.role,
      content: m.content,
      attachments: JSON.stringify(m.attachments),
    }));
    const latest = [...history].reverse().find((m) => m.role === 'user');
    let replyText = await generateReply(llm, history, latest?.content || '');
    if (!replyText) replyText = BBM_FALLBACK;

    await store.addUsageEvent({ id: randomUUID(), user_id: req.user.id });
    res.json({ assistant: { role: 'assistant', content: replyText, attachments: [] } });
  });

  return router;
}
