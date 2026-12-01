import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import { EyeOff, VenetianMask } from 'lucide-react';
import { api, ApiError, messageForError } from '@/lib/api';
import { MAX_IMAGES, messageAttachments, readImageFiles } from '@/lib/images';
import { pickSuggestions } from '@/lib/suggestions';
import type { Attachment, Chat, Message } from '@/lib/types';
import { cn } from '@/lib/utils';
import type { ShellContext } from '@/components/layout/app-shell';
import { Banner, useToast } from '@/components/ui/feedback';
import { CopyButton } from '@/components/ui/copy-button';
import { Conversation, ConversationContent } from '@/components/ai/conversation';
import { Message as ChatMessage, Response } from '@/components/ai/message';
import { PromptInput } from '@/components/ai/prompt-input';
import { AiLoader } from '@/components/ai/loader';
import { BrandMark } from '@/components/layout/brand';

const DEFAULT_CHAT_TITLES = new Set(['Новый диалог', 'Новый диалог с ББМ']);
const TITLE_POLL_INTERVAL_MS = 750;
const TITLE_POLL_TIMEOUT_MS = 10_000;

function isDefaultTitle(title: string | null | undefined): boolean {
  return !title || DEFAULT_CHAT_TITLES.has(title);
}

function limitLockedText(resetAt: string): string {
  const until = Date.parse(resetAt);
  if (Number.isNaN(until)) {
    return 'Лимит сообщений исчерпан — отправка временно недоступна. Сбросить лимиты можно в настройках.';
  }
  const time = new Date(until).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  return `Лимит сообщений исчерпан — отправка возобновится около ${time}. Сбросить лимиты можно в настройках.`;
}

async function waitForGeneratedTitle(id: string, signal: AbortSignal): Promise<string | null> {
  const deadline = Date.now() + TITLE_POLL_TIMEOUT_MS;
  while (!signal.aborted && Date.now() < deadline) {
    await new Promise<void>((resolve) => setTimeout(resolve, TITLE_POLL_INTERVAL_MS));
    if (signal.aborted || Date.now() >= deadline) return null;
    try {
      const { chats } = await api.listChats(signal);
      const title = chats.find((c) => c.id === id)?.title;
      if (title && !isDefaultTitle(title)) return title;
    } catch {
      if (signal.aborted) return null;
    }
  }
  return null;
}

export default function ChatPage() {
  const { chatId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const toast = useToast();
  const shell = useOutletContext<ShellContext>();

  const [chat, setChat] = useState<Chat | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [suggestions, setSuggestions] = useState<string[]>(() => pickSuggestions(3));
  const [error, setError] = useState<string | null>(null);
  const [incognito, setIncognito] = useState(false);
  const [limitLocked, setLimitLocked] = useState<string | null>(null);

  useEffect(() => {
    if (!limitLocked) return;
    const until = Date.parse(limitLocked);
    if (Number.isNaN(until)) return;
    const timer = setTimeout(() => setLimitLocked(null), Math.max(1000, until - Date.now() + 1000));
    return () => clearTimeout(timer);
  }, [limitLocked]);
  const abortRef = useRef<AbortController | null>(null);
  const sendEpochRef = useRef(0);
  const locallyCreatedRef = useRef<Set<string>>(new Set());
  const contextEpochRef = useRef(0);
  const freshChatRef = useRef<number | null>(null);
  const titlePollRef = useRef<{ id: string; ac: AbortController } | null>(null);
  const chatIdRef = useRef(chatId);
  const { applyChatTitle } = shell;

  useEffect(() => {
    if (!chatId) setSuggestions(pickSuggestions(3));
  }, [chatId, location.key]);

  useEffect(() => {
    const marker = (location.state as { freshChat?: unknown } | null)?.freshChat;
    if (typeof marker !== 'number' || freshChatRef.current === marker) return;
    freshChatRef.current = marker;
    contextEpochRef.current += 1;
    setIncognito(false);
    setChat(null);
    setMessages([]);
    setInput('');
    setAttachments([]);
    setError(null);
    setSuggestions(pickSuggestions(3));
  }, [location.state]);

  useEffect(() => {
    if (!chatId) {
      setChat(null);
      setMessages([]);
      setAttachments([]);
      setLoading(false);
      return;
    }
    if (locallyCreatedRef.current.has(chatId)) {
      setLoading(false);
      return;
    }
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    const epoch = sendEpochRef.current;
    setLoading(true);
    setError(null);
    api
      .getChat(chatId, ac.signal)
      .then(({ chat: c, messages: m }) => {
        setChat(c);
        if (sendEpochRef.current === epoch) setMessages(m);
      })
      .catch((err) => {
        if (ac.signal.aborted) return;
        setError(messageForError(err));
      })
      .finally(() => {
        if (!ac.signal.aborted) setLoading(false);
      });
    return () => ac.abort();
  }, [chatId]);

  useEffect(() => {
    chatIdRef.current = chatId;
  }, [chatId]);

  useEffect(() => {
    const poll = titlePollRef.current;
    if (poll && poll.id !== chatId) {
      poll.ac.abort();
      titlePollRef.current = null;
    }
  }, [chatId]);

  useEffect(() => () => titlePollRef.current?.ac.abort(), []);

  useEffect(() => {
    contextEpochRef.current += 1;
    if (chatId) {
      setIncognito(false);
      setError(null);
    }
  }, [chatId]);

  const toggleIncognito = () => {
    const next = !incognito;
    contextEpochRef.current += 1;
    setIncognito(next);
    setMessages([]);
    setInput('');
    setAttachments([]);
    setSuggestions(pickSuggestions(3));
    setError(null);
    if (next && chatId) navigate('/chat', { replace: true });
  };

  const watchTitle = useCallback(
    (id: string) => {
      if (chatIdRef.current !== id) return;
      titlePollRef.current?.ac.abort();
      const poll = { id, ac: new AbortController() };
      titlePollRef.current = poll;
      void waitForGeneratedTitle(id, poll.ac.signal).then((title) => {
        if (!title || titlePollRef.current !== poll) return;
        titlePollRef.current = null;
        applyChatTitle(id, title);
        setChat((prev) =>
          prev && prev.id === id && prev.title !== title ? { ...prev, title } : prev,
        );
      });
    },
    [applyChatTitle],
  );

  const applySendError = useCallback(
    (err: unknown) => {
      const message = messageForError(err);
      setError(message);
      toast.push(message, 'error');
      if (err instanceof ApiError && err.status === 429) {
        const payload = err.data as { resetAt?: unknown } | null;
        const resetAt = payload && typeof payload.resetAt === 'string' ? payload.resetAt : '';
        setLimitLocked(resetAt || 'limited');
      }
    },
    [toast],
  );

  const submit = useCallback(
    async (override?: string) => {
      const content = (override ?? input).trim();
      if ((!content && attachments.length === 0) || sending) return;
      if (limitLocked) {
        toast.push(limitLockedText(limitLocked), 'error');
        return;
      }

      const files = attachments;
      const tempId = `local-${Date.now()}`;
      const optimistic: Message = { id: tempId, role: 'user', content, attachments: files };
      setMessages((prev) => [...prev, optimistic]);
      setInput('');
      setAttachments([]);
      setSending(true);
      setError(null);

      if (incognito) {
        const epoch = contextEpochRef.current;
        try {
          const history = [...messages, optimistic].slice(-20).map((m) => ({
            role: m.role === 'assistant' ? ('assistant' as const) : ('user' as const),
            content: m.content,
            attachments: messageAttachments(m),
          }));
          const { assistant } = await api.complete(history);
          if (contextEpochRef.current !== epoch) return;
          setMessages((prev) => [
            ...prev,
            { id: `incognito-${Date.now()}`, role: 'assistant', content: assistant.content },
          ]);
        } catch (err) {
          if (contextEpochRef.current !== epoch) return;
          setMessages((prev) => prev.filter((m) => m.id !== tempId));
          setInput(content);
          setAttachments(files);
          applySendError(err);
        } finally {
          setSending(false);
        }
        return;
      }

      sendEpochRef.current += 1;
      let createdId: string | undefined;
      const awaitingTitle =
        content.length > 0 && messages.length === 0 && isDefaultTitle(chat?.title);
      try {
        let id = chatId;
        if (!id) {
          const { chat: created } = await api.createChat();
          id = created.id;
          createdId = created.id;
          locallyCreatedRef.current.add(created.id);
          setChat(created);
          navigate(`/chat/${created.id}`, { replace: true });
        }
        const res = await api.sendMessage(id, content, files);
        setMessages((prev) => [...prev.filter((m) => m.id !== tempId), res.user, res.assistant]);
        if (awaitingTitle) watchTitle(id);
      } catch (err) {
        setMessages((prev) => prev.filter((m) => m.id !== tempId));
        setInput(content);
        setAttachments(files);
        applySendError(err);
      } finally {
        if (createdId) locallyCreatedRef.current.delete(createdId);
        setSending(false);
      }
    },
    [input, attachments, sending, chatId, navigate, toast, incognito, messages, chat, watchTitle, limitLocked, applySendError],
  );

  const addFiles = useCallback(
    async (files: File[]) => {
      if (files.length === 0) return;
      const { attachments: picked, errors } = await readImageFiles(files, attachments.length);
      if (picked.length > 0) {
        setAttachments((prev) => [...prev, ...picked].slice(0, MAX_IMAGES));
      }
      errors.forEach((err) => toast.push(err, 'error'));
    },
    [attachments.length, toast],
  );

  const listedTitle = chatId ? shell.chats?.find((c) => c.id === chatId)?.title : undefined;
  const title = incognito ? 'Временный чат' : listedTitle || chat?.title || 'Новый диалог';

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {}
      <div className="px-6 pt-5 sm:px-8">
        <div className="flex w-full items-center justify-between gap-3">
          <h1 className="min-w-0 flex-1 truncate text-xl font-semibold tracking-tight">{title}</h1>
          <button
            type="button"
            onClick={toggleIncognito}
            aria-pressed={incognito}
            aria-label="Инкогнито"
            title={incognito ? 'Выйти из инкогнито' : 'Включить инкогнито — чат не сохранится'}
            className={cn(
              'flex h-10 w-10 shrink-0 items-center justify-center rounded-full border',
              'transition-colors duration-150 ease-out',
              incognito
                ? 'border-dashed border-accent/60 bg-accent/10 text-accent'
                : 'border-transparent text-muted-foreground hover:bg-muted/70 hover:text-foreground',
            )}
          >
            <VenetianMask className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {error && (
        <div className="px-4 pt-3 sm:px-6">
          <div className="mx-auto w-full max-w-3xl">
            <Banner tone="error" onDismiss={() => setError(null)}>
              {error}
            </Banner>
          </div>
        </div>
      )}

      <div className="min-h-0 flex-1">
        {loading ? (
          <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
            <AiLoader label="Загружаем переписку" />
          </div>
        ) : messages.length === 0 && !sending ? (
          <div className="flex h-full items-center justify-center px-4 py-10">
            <div className="w-full max-w-xl text-center">
              {incognito ? (
                <>
                  <span
                    className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-dashed border-accent/50 bg-accent/10 text-accent"
                    aria-hidden="true"
                  >
                    <EyeOff className="h-5 w-5" />
                  </span>
                  <p className="mx-auto mt-4 max-w-md text-sm text-muted-foreground">
                    Этот чат не сохранится в истории — переписка исчезнет, как только вы выйдете
                    из инкогнито.
                  </p>
                </>
              ) : (
                <>
                  <BrandMark size={48} className="mx-auto text-foreground/90" />
                  <h2 className="mt-4 text-balance text-xl font-semibold">
                    Привет! Я Большая бестолковая модель (ББМ)
                  </h2>
                  <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
                    Задайте вопрос или прикрепите изображение — отвечу по делу.
                  </p>
                </>
              )}
              <ul className="mt-6 grid gap-2 sm:grid-cols-3">
                {suggestions.map((s) => (
                  <li key={s}>
                    <button
                      type="button"
                      onClick={() => submit(s)}
                      className="h-full w-full rounded-xl border border-border bg-card px-3 py-3 text-left text-sm text-muted-foreground transition-[color,background-color,border-color,transform] duration-150 ease-out hover:border-ring/40 hover:bg-muted/50 hover:text-foreground active:scale-[0.99]"
                    >
                      {s}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ) : (
          <Conversation className="h-full">
            <ConversationContent>
              {incognito && (
                <p className="flex w-fit items-center gap-1.5 rounded-full border border-dashed border-accent/40 bg-accent/5 px-2.5 py-0.5 text-xs font-medium text-accent">
                  <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                  История не сохраняется
                </p>
              )}
              {messages.map((m) =>
                m.role === 'user' ? (
                  <ChatMessage key={m.id} from="user">
                    {m.content && <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{m.content}</p>}
                    <MessageImages attachments={messageAttachments(m)} />
                  </ChatMessage>
                ) : (
                  <ChatMessage key={m.id} from="assistant">
                    <Response>{m.content}</Response>
                    {m.content && (
                      <div className="mt-1.5">
                        <CopyButton
                          value={m.content}
                          size="icon"
                          variant="ghost"
                          hint
                          label="Скопировать"
                        />
                      </div>
                    )}
                  </ChatMessage>
                ),
              )}
              {sending && (
                <ChatMessage from="assistant">
                  <AiLoader />
                </ChatMessage>
              )}
            </ConversationContent>
          </Conversation>
        )}
      </div>

      {}
      <div className="px-3 pb-4 pt-2 sm:px-6">
        <div className="mx-auto w-full max-w-3xl">
          <PromptInput
            value={input}
            onChange={setInput}
            onSubmit={() => submit()}
            busy={sending}
            disabled={Boolean(limitLocked)}
            attachments={attachments}
            onAttachFiles={addFiles}
            onRemoveAttachment={(i) =>
              setAttachments((prev) => prev.filter((_, idx) => idx !== i))
            }
          />
          {limitLocked ? (
            <p className="mt-2 text-center text-xs text-accent" role="status">
              {limitLockedText(limitLocked)}
            </p>
          ) : (
            <p className="mt-2 text-center text-xs text-muted-foreground">
              ББМ может ошибаться. Проверяйте важные факты.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function MessageImages({ attachments }: { attachments: Attachment[] }) {
  if (attachments.length === 0) return null;
  return (
    <ul className={cn('flex flex-wrap gap-2', attachments.length > 1 && 'grid grid-cols-2')}>
      {attachments.map((a, i) => (
        <li key={`${a.name ?? 'img'}-${i}`}>
          <img
            src={a.dataUrl}
            alt={a.name ?? `Изображение ${i + 1}`}
            loading="lazy"
            className="max-h-56 max-w-full rounded-lg border border-border object-contain"
          />
        </li>
      ))}
    </ul>
  );
}
