import type {
  Attachment,
  Chat,
  McpProbe,
  McpServer,
  Message,
  MintedToken,
  SessionUser,
  Skill,
  Token,
  Usage,
  User,
} from './types';

const TOKEN_KEY = 'zabluzh.token';

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
  }
}

export class ApiError extends Error {
  status: number;
  code: string;
  data: unknown;
  constructor(status: number, code: string, data: unknown = null) {
    super(code);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  auth?: boolean;
  signal?: AbortSignal;
}

async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, auth = true, signal } = opts;
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (auth) {
    const token = getStoredToken();
    if (token) headers['Authorization'] = `Bearer ${token}`;
  }

  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers,
      credentials: 'include',
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
  } catch {
    throw new ApiError(0, 'network_error');
  }

  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    const code =
      data && typeof data === 'object' && 'error' in data
        ? String((data as { error: unknown }).error)
        : `http_${res.status}`;
    throw new ApiError(res.status, code, data);
  }

  return data as T;
}

export const errorMessages: Record<string, string> = {
  network_error: 'Нет связи с сервисом. Проверьте, запущен ли бэкенд.',
  invalid_credentials: 'Неверное имя пользователя или пароль.',
  username_taken: 'Такое имя уже занято. Придумайте другое.',
  invalid_input: 'Проверьте поля формы — данные не приняты.',
  user_not_found: 'Пользователь не найден.',
  chat_not_found: 'Диалог не найден.',
  server_not_found: 'MCP-сервер не найден.',
  skill_not_found: 'Скилл не найден.',
  skill_md_missing: 'В архиве нет файла SKILL.md — скилл не загружен.',
  forbidden: 'Доступ запрещён.',
  unauthorized: 'Нужно войти в систему.',
  token_expired: 'Сессия истекла, войдите заново.',
  reset_unavailable: 'Сброс лимитов недоступен — он уже использован или срок его действия истёк.',
  usage_limit_exceeded: 'Лимит сообщений исчерпан. Сбросьте лимиты в настройках или дождитесь снятия ограничения.',
  not_found: 'Запрошенный ресурс не найден.',
  internal_error: 'Внутренняя ошибка сервиса.',
};

export function messageForError(err: unknown): string {
  if (err instanceof ApiError) {
    return errorMessages[err.code] || `Ошибка: ${err.code}`;
  }
  return 'Непредвиденная ошибка.';
}

export const api = {
  register: (input: { username: string; password: string; email?: string }) =>
    request<{ id: string; username: string }>('/auth/register', {
      method: 'POST',
      body: input,
      auth: false,
    }),

  login: (input: { username: string; password: string }) =>
    request<{ token: string; user: SessionUser }>('/auth/login', {
      method: 'POST',
      body: input,
      auth: false,
    }),

  me: (signal?: AbortSignal) => request<{ user: SessionUser }>('/me', { signal }),

  updateMe: (input: { displayName?: string; avatar?: string }) =>
    request<{ user: SessionUser }>('/me', { method: 'PATCH', body: input }),

  listUsers: (signal?: AbortSignal) => request<{ users: User[] }>('/users', { signal }),

  listMyTokens: (signal?: AbortSignal) =>
    request<{ tokens: Token[] }>('/me/tokens', { signal }),

  mintTokenForUser: (userId: string, name?: string) =>
    request<MintedToken>(`/users/${encodeURIComponent(userId)}/tokens`, {
      method: 'POST',
      body: { name },
    }),

  deleteToken: (id: string) =>
    request<{ ok: true }>(`/me/tokens/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  listChats: (signal?: AbortSignal) => request<{ chats: Chat[] }>('/chats', { signal }),

  createChat: (title?: string) =>
    request<{ chat: Chat }>('/chats', { method: 'POST', body: { title } }),

  getChat: (chatId: string, signal?: AbortSignal) =>
    request<{ chat: Chat; messages: Message[] }>(`/chats/${encodeURIComponent(chatId)}`, {
      signal,
    }),

  updateChat: (chatId: string, title: string) =>
    request<{ chat: Chat }>(`/chats/${encodeURIComponent(chatId)}`, {
      method: 'PATCH',
      body: { title },
    }),

  deleteChat: (chatId: string) =>
    request<{ ok: true }>(`/chats/${encodeURIComponent(chatId)}`, { method: 'DELETE' }),

  sendMessage: (chatId: string, content: string, attachments?: Attachment[]) =>
    request<{ user: Message; assistant: Message }>(
      `/chats/${encodeURIComponent(chatId)}/messages`,
      {
        method: 'POST',
        body: attachments && attachments.length > 0 ? { content, attachments } : { content },
      },
    ),

  complete: (
    messages: Array<{ role: 'user' | 'assistant'; content: string; attachments?: Attachment[] }>,
  ) =>
    request<{ assistant: { role: 'assistant'; content: string; attachments: Attachment[] } }>(
      '/agent/complete',
      { method: 'POST', body: { messages } },
    ),

  listMcp: (signal?: AbortSignal) => request<{ servers: McpServer[] }>('/mcp', { signal }),

  addMcp: (input: {
    name: string;
    url: string;
    auth: { type: 'none' } | { type: 'api_key'; header: string; value: string };
  }) => request<{ server: McpServer; probe: McpProbe }>('/mcp', { method: 'POST', body: input }),

  deleteMcp: (id: string) =>
    request<{ ok: true }>(`/mcp/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  listSkills: (signal?: AbortSignal) => request<{ skills: Skill[] }>('/skills', { signal }),

  addSkill: (input: { filename: string; dataBase64: string }) =>
    request<{ skill: Skill }>('/skills', { method: 'POST', body: input }),

  deleteSkill: (id: string) =>
    request<{ ok: true }>(`/skills/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  getUsage: (signal?: AbortSignal) => request<Usage>('/usage', { signal }),

  resetUsage: () => request<{ ok: true; usedAt: string }>('/usage/reset', { method: 'POST' }),
};
