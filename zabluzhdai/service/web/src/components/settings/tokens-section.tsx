import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { KeyRound, Plus, Trash2 } from 'lucide-react';
import { api, messageForError } from '@/lib/api';
import type { MintedToken, Token } from '@/lib/types';
import { formatDateTime } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { CopyButton } from '@/components/ui/copy-button';
import { Field, Input, useAutoFocus } from '@/components/ui/input';
import {
  Banner,
  ConfirmButton,
  EmptyState,
  LoadingBlock,
  Modal,
  Spinner,
  useToast,
} from '@/components/ui/feedback';

export function TokensSection({ userId }: { userId?: string }) {
  const toast = useToast();

  const [tokens, setTokens] = useState<Token[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState('api-token');
  const [ownerId, setOwnerId] = useState<string | null>(userId ?? null);
  const [minted, setMinted] = useState<MintedToken | null>(null);
  const [busy, setBusy] = useState(false);
  const nameRef = useAutoFocus<HTMLInputElement>(addOpen);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const { tokens: list } = await api.listMyTokens(signal);
      setTokens(list);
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
    if (ownerId || !addOpen) return;
    api
      .me()
      .then(({ user }) => setOwnerId(user.id))
      .catch(() => {
      });
  }, [ownerId, addOpen]);

  useEffect(() => {
    if (!addOpen) return;
    setMinted(null);
    setName('api-token');
  }, [addOpen]);

  const mint = async (e: FormEvent) => {
    e.preventDefault();
    if (!ownerId) {
      toast.push('Не удалось определить пользователя — попробуйте позже.', 'error');
      return;
    }
    setBusy(true);
    try {
      const res = await api.mintTokenForUser(ownerId, name.trim() || undefined);
      setMinted(res);
      toast.push('Токен выпущен.', 'success');
      await load();
    } catch (err) {
      toast.push(messageForError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    try {
      await api.deleteToken(id);
      setTokens((prev) => (prev ? prev.filter((t) => t.id !== id) : prev));
      toast.push('Токен удалён.', 'success');
    } catch (err) {
      toast.push(messageForError(err), 'error');
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <section aria-labelledby="tokens-list-title" className="flex min-h-0 flex-1 flex-col">
        <div className="flex shrink-0 items-center justify-between gap-3">
          <h3 id="tokens-list-title" className="text-sm font-semibold">
            Ваши токены
          </h3>
          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="icon"
              onClick={() => setAddOpen(true)}
              aria-label="Выпустить токен"
              title="Выпустить токен"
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
          {tokens === null && !error ? (
            <div className="flex h-full items-center justify-center">
              <div className="w-full max-w-xs">
                <LoadingBlock lines={2} label="Загрузка токенов" />
              </div>
            </div>
          ) : tokens && tokens.length === 0 ? (
            <div className="flex h-full items-center justify-center">
              <EmptyState
                icon={<KeyRound className="h-6 w-6" />}
                title="Токенов пока нет"
                description="Выпустите первый токен — он появится в этом списке."
              />
            </div>
          ) : (
            <ul className="scrollbar-slim h-full space-y-2 overflow-y-auto pr-1">
              {tokens?.map((t) => (
                <li
                  key={t.id}
                  className="flex items-center gap-3 rounded-lg border border-border px-3 py-2.5 transition-colors duration-150 ease-out hover:bg-muted/30"
                >
                  <KeyRound className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{t.name}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      создан {formatDateTime(t.created_at)}
                    </p>
                  </div>
                  <ConfirmButton
                    onConfirm={() => remove(t.id)}
                    confirmLabel="Удалить"
                    title="Удалить токен?"
                    description={`«${t.name}» перестанет работать — действие необратимо.`}
                    className="h-8 w-8 shrink-0 p-0"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    <span className="sr-only">Удалить токен</span>
                  </ConfirmButton>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <Modal
        open={addOpen}
        onClose={() => {
          if (!busy) setAddOpen(false);
        }}
        title="Новый API-токен"
        description="Токен действует от имени вашей учётной записи."
        footer={
          minted ? (
            <Button onClick={() => setAddOpen(false)}>Готово</Button>
          ) : (
            <>
              <Button variant="secondary" onClick={() => setAddOpen(false)} disabled={busy}>
                Отмена
              </Button>
              <Button type="submit" form="token-mint-form" disabled={busy || !ownerId}>
                {busy ? <Spinner /> : <KeyRound className="h-4 w-4" aria-hidden="true" />}
                Выпустить токен
              </Button>
            </>
          )
        }
      >
        {minted ? (
          <div className="animate-fade-in rounded-lg border border-ok/30 bg-ok/5 p-3" role="status">
            <p className="text-sm font-medium">Токен выпущен</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Скопируйте значение сейчас — позже оно не отображается.
            </p>
            <div className="mt-2 flex items-start gap-2">
              <code className="min-w-0 flex-1 select-all whitespace-pre-wrap break-all rounded-md border border-border bg-muted/50 px-2 py-1.5 font-mono text-xs">
                {minted.token}
              </code>
              <CopyButton
                value={minted.token}
                size="icon"
                variant="outline"
                label="Скопировать токен"
              />
            </div>
          </div>
        ) : (
          <form id="token-mint-form" onSubmit={mint} noValidate>
            <Field label="Название" htmlFor="token-name">
              <Input
                id="token-name"
                ref={nameRef}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="api-token"
                maxLength={64}
              />
            </Field>
          </form>
        )}
      </Modal>
    </div>
  );
}
