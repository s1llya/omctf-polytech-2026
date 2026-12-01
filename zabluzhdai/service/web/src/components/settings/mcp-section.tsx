import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Activity, KeyRound, Plug, Plus, RefreshCw, Server, Trash2 } from 'lucide-react';
import { api, messageForError } from '@/lib/api';
import type { McpProbe, McpServer } from '@/lib/types';
import { formatDateTime } from '@/lib/utils';
import { Badge } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Field, Input, useAutoFocus } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import {
  Banner,
  ConfirmButton,
  EmptyState,
  LoadingBlock,
  Modal,
  Spinner,
  useToast,
} from '@/components/ui/feedback';

type AuthType = 'none' | 'api_key';

function statusTone(status: string): 'ok' | 'danger' | 'neutral' {
  if (status.startsWith('http_2')) return 'ok';
  if (status === 'unreachable' || status === 'error') return 'danger';
  return 'neutral';
}

export function McpSection() {
  const toast = useToast();

  const [servers, setServers] = useState<McpServer[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [authType, setAuthType] = useState<AuthType>('none');
  const [authHeader, setAuthHeader] = useState('');
  const [authValue, setAuthValue] = useState('');
  const [adding, setAdding] = useState(false);
  const [probe, setProbe] = useState<{ server: McpServer; probe: McpProbe } | null>(null);
  const nameRef = useAutoFocus<HTMLInputElement>(addOpen);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const { servers: list } = await api.listMcp(signal);
      setServers(list);
      setError(null);
    } catch (err) {
      if (signal?.aborted) return;
      setError(messageForError(err));
    }
  }, []);

  useEffect(() => {
    const ac = new AbortController();
    load(ac.signal);
    return () => ac.abort();
  }, [load]);

  useEffect(() => {
    if (!addOpen) return;
    setName('');
    setUrl('');
    setAuthType('none');
    setAuthHeader('');
    setAuthValue('');
    setProbe(null);
  }, [addOpen]);

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !url.trim()) {
      toast.push('Заполните название и адрес сервера.', 'error');
      return;
    }
    if (authType === 'api_key' && (!authHeader.trim() || !authValue)) {
      toast.push('Укажите заголовок и значение API-ключа.', 'error');
      return;
    }
    setAdding(true);
    try {
      const res = await api.addMcp({
        name: name.trim(),
        url: url.trim(),
        auth:
          authType === 'api_key'
            ? { type: 'api_key', header: authHeader.trim(), value: authValue }
            : { type: 'none' },
      });
      setProbe(res);
      setServers((prev) => (prev ? [res.server, ...prev.filter((s) => s.id !== res.server.id)] : [res.server]));
      toast.push('MCP-сервер добавлен и опрошен.', 'success');
    } catch (err) {
      toast.push(messageForError(err), 'error');
    } finally {
      setAdding(false);
    }
  };

  const remove = async (id: string) => {
    try {
      await api.deleteMcp(id);
      setServers((prev) => (prev ? prev.filter((s) => s.id !== id) : prev));
      setProbe((p) => (p && p.server.id === id ? null : p));
      toast.push('MCP-сервер удалён.', 'success');
    } catch (err) {
      toast.push(messageForError(err), 'error');
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <section aria-labelledby="mcp-list-title" className="flex min-h-0 flex-1 flex-col">
        <div className="flex shrink-0 items-center justify-between gap-3">
          <h3 id="mcp-list-title" className="text-sm font-semibold">
            Подключённые серверы
          </h3>
          <div className="flex items-center gap-1.5">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => load()}
              aria-label="Обновить список MCP-серверов"
              title="Обновить"
              className="text-muted-foreground"
            >
              <RefreshCw className="h-4 w-4" />
            </Button>
            <Button
              variant="outline"
              size="icon"
              onClick={() => setAddOpen(true)}
              aria-label="Добавить MCP-сервер"
              title="Добавить сервер"
            >
              <Plus className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {error && (
          <div className="mt-3 shrink-0">
            <Banner tone="error">{error}</Banner>
          </div>
        )}

        <div className="mt-3 min-h-0 flex-1">
          {servers === null && !error ? (
            <div className="flex h-full items-center justify-center">
              <div className="w-full max-w-xs">
                <LoadingBlock lines={2} label="Загрузка MCP-серверов" />
              </div>
            </div>
          ) : servers && servers.length === 0 ? (
            <div className="flex h-full items-center justify-center">
              <EmptyState
                icon={<Server className="h-6 w-6" />}
                title="Серверов пока нет"
                description="Подключите первый MCP-сервер, чтобы расширить возможности ББМ."
              />
            </div>
          ) : (
            <ul className="scrollbar-slim h-full space-y-2 overflow-y-auto pr-1">
              {servers?.map((s) => (
                <li
                  key={s.id}
                  className="rounded-lg border border-border px-3 py-2.5 transition-colors duration-150 ease-out hover:bg-muted/30"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{s.name}</p>
                      <p className="mt-0.5 truncate font-mono text-xs text-muted-foreground" title={s.url}>
                        {s.url}
                      </p>
                      {s.auth?.type === 'api_key' && (
                        <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-muted-foreground">
                          <KeyRound className="h-3 w-3 shrink-0" aria-hidden="true" />
                          API Ключ{s.auth.header ? ` · ${s.auth.header}` : ''}
                        </p>
                      )}
                    </div>
                    <Badge tone={statusTone(s.status)}>{s.status}</Badge>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-3">
                    <span className="truncate text-xs text-muted-foreground">
                      добавлен {formatDateTime(s.created_at)}
                    </span>
                    <ConfirmButton
                      onConfirm={() => remove(s.id)}
                      confirmLabel="Удалить"
                      title="Удалить MCP-сервер?"
                      description={`«${s.name}» будет отключён от агента.`}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Удалить
                    </ConfirmButton>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <Modal
        open={addOpen}
        onClose={() => {
          if (!adding) setAddOpen(false);
        }}
        title="Новый MCP-сервер"
        description="Сервис обратится по адресу и покажет результат проверки."
        footer={
          probe ? (
            <Button onClick={() => setAddOpen(false)}>Готово</Button>
          ) : (
            <>
              <Button variant="secondary" onClick={() => setAddOpen(false)} disabled={adding}>
                Отмена
              </Button>
              <Button type="submit" form="mcp-add-form" disabled={adding}>
                {adding ? <Spinner /> : <Plug className="h-4 w-4" aria-hidden="true" />}
                Добавить сервер
              </Button>
            </>
          )
        }
      >
        {probe ? (
          <div className="animate-fade-in rounded-lg border border-border bg-muted/30 p-3" role="status">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              <span className="text-sm font-medium">Проверка подключения</span>
              <Badge tone={statusTone(probe.probe.status)} className="ml-auto">
                {probe.probe.status}
              </Badge>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              {probe.server.name} · {probe.server.url}
            </p>
            <pre className="scrollbar-slim mt-2 max-h-40 overflow-auto whitespace-pre-wrap rounded-md border border-border bg-background p-2 font-mono text-xs text-muted-foreground">
              {probe.probe.preview || '— пусто —'}
            </pre>
          </div>
        ) : (
          <form id="mcp-add-form" onSubmit={add} noValidate>
            <Field label="Название" htmlFor="mcp-name">
              <Input
                id="mcp-name"
                ref={nameRef}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Внутренний поисковик"
                maxLength={64}
              />
            </Field>
            <Field label="Адрес (URL)" htmlFor="mcp-url">
              <Input
                id="mcp-url"
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://mcp.example.com/mcp"
                spellCheck={false}
              />
            </Field>
            <Field
              label="Авторизация"
              hint={
                authType === 'api_key'
                  ? 'Заголовок с ключом будет отправлен серверу при проверке.'
                  : 'Сервер будет опрашиваться без дополнительных заголовков.'
              }
              htmlFor="mcp-auth-select"
            >
              <Select
                id="mcp-auth-select"
                value={authType}
                onChange={(v) => setAuthType(v as AuthType)}
                options={[
                  { value: 'none', label: 'None' },
                  { value: 'api_key', label: 'API Ключ' },
                ]}
              />
            </Field>
            {authType === 'api_key' && (
              <div className="animate-fade-in">
                <Field label="Заголовок" htmlFor="mcp-auth-header">
                  <Input
                    id="mcp-auth-header"
                    value={authHeader}
                    onChange={(e) => setAuthHeader(e.target.value)}
                    placeholder="X-Api-Key"
                    maxLength={128}
                    spellCheck={false}
                  />
                </Field>
                <Field label="Значение" htmlFor="mcp-auth-value">
                  <Input
                    id="mcp-auth-value"
                    type="password"
                    value={authValue}
                    onChange={(e) => setAuthValue(e.target.value)}
                    placeholder="секретный ключ"
                    maxLength={2048}
                    autoComplete="off"
                    spellCheck={false}
                  />
                </Field>
              </div>
            )}
          </form>
        )}
      </Modal>
    </div>
  );
}
