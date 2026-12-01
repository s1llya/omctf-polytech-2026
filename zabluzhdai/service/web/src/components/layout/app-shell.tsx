import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Check, Menu, MessageSquare, Pencil, Plus, Settings, Trash2, X } from 'lucide-react';
import { api, messageForError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { Chat } from '@/lib/types';
import { cn } from '@/lib/utils';
import { usePresence } from '@/lib/use-presence';
import { Button } from '@/components/ui/button';
import { LoadingBlock, Modal, Spinner, useToast } from '@/components/ui/feedback';
import { SettingsModal } from '@/components/settings/settings-modal';
import { BrandLockup } from './brand';

export interface ShellContext {
  chats: Chat[] | null;
  applyChatTitle: (id: string, title: string) => void;
}

function ChatList({
  chats,
  renamingId,
  renameBusyId,
  onNavigate,
  onStartRename,
  onRenameCommit,
  onRenameCancel,
  onDelete,
}: {
  chats: Chat[] | null;
  renamingId: string | null;
  renameBusyId: string | null;
  onNavigate?: () => void;
  onStartRename: (chat: Chat) => void;
  onRenameCommit: (id: string, title: string) => void;
  onRenameCancel: () => void;
  onDelete: (chat: Chat) => void;
}) {
  if (chats === null) {
    return (
      <div className="px-2 py-1">
        <LoadingBlock lines={3} label="Загрузка диалогов" />
      </div>
    );
  }
  if (chats.length === 0) {
    return <p className="px-2 py-1 text-xs leading-relaxed text-muted-foreground">Диалогов пока нет — начните первый.</p>;
  }
  return (
    <ul className="space-y-0.5">
      {chats.map((c) => (
        <ChatRow
          key={c.id}
          chat={c}
          renaming={renamingId === c.id}
          saving={renameBusyId === c.id}
          onNavigate={onNavigate}
          onStartRename={onStartRename}
          onRenameCommit={onRenameCommit}
          onRenameCancel={onRenameCancel}
          onDelete={onDelete}
        />
      ))}
    </ul>
  );
}

function ChatRow({
  chat,
  renaming,
  saving,
  onNavigate,
  onStartRename,
  onRenameCommit,
  onRenameCancel,
  onDelete,
}: {
  chat: Chat;
  renaming: boolean;
  saving: boolean;
  onNavigate?: () => void;
  onStartRename: (chat: Chat) => void;
  onRenameCommit: (id: string, title: string) => void;
  onRenameCancel: () => void;
  onDelete: (chat: Chat) => void;
}) {
  const title = chat.title || 'Без названия';
  const [value, setValue] = useState(chat.title || '');
  const inputRef = useRef<HTMLInputElement>(null);
  const doneRef = useRef(false);

  useEffect(() => {
    if (!renaming) return;
    setValue(chat.title || '');
    doneRef.current = false;
    const raf = requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
    return () => cancelAnimationFrame(raf);
  }, [renaming, chat.title]);

  const cancel = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    onRenameCancel();
  };

  const commit = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    const next = value.trim();
    if (!next || next === (chat.title || '')) {
      onRenameCancel();
      return;
    }
    onRenameCommit(chat.id, next);
  };

  if (renaming) {
    return (
      <li className="flex items-center gap-1.5 py-0.5">
        <input
          ref={inputRef}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commit();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              cancel();
            }
          }}
          onBlur={commit}
          disabled={saving}
          maxLength={120}
          aria-label="Новое название диалога"
          placeholder="О чём этот диалог?"
          className="h-8 min-w-0 flex-1 rounded-md border border-input bg-background px-2.5 text-sm text-foreground placeholder:text-muted-foreground transition-colors focus-visible:border-foreground/35 focus-visible:outline-none disabled:opacity-60"
        />
        {}
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={commit}
          disabled={saving}
          aria-label="Сохранить название"
          title="Сохранить (Enter)"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors duration-150 ease-out hover:bg-muted hover:text-foreground disabled:opacity-60"
        >
          {saving ? <Spinner /> : <Check className="h-4 w-4" aria-hidden="true" />}
        </button>
      </li>
    );
  }

  return (
    <li className="group relative">
      <NavLink
        to={`/chat/${chat.id}`}
        onClick={onNavigate}
        className={({ isActive }) =>
          cn(
            'flex items-center gap-2 rounded-md py-2 pl-2.5 pr-16 text-sm transition-colors duration-150 ease-out',
            isActive
              ? 'bg-accent/10 font-medium text-accent'
              : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground',
          )
        }
      >
        <MessageSquare className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className="truncate">{title}</span>
      </NavLink>
      {}
      <div className="absolute right-1 top-1/2 flex -translate-y-1/2 items-center gap-0.5 opacity-100 transition-opacity duration-150 ease-out md:pointer-events-none md:opacity-0 md:group-hover:pointer-events-auto md:group-hover:opacity-100 md:group-focus-within:pointer-events-auto md:group-focus-within:opacity-100">
        <button
          type="button"
          onClick={() => onStartRename(chat)}
          aria-label={`Переименовать диалог «${title}»`}
          title="Переименовать"
          className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors duration-150 ease-out hover:bg-muted hover:text-foreground"
        >
          <Pencil className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onDelete(chat)}
          aria-label={`Удалить диалог «${title}»`}
          title="Удалить"
          className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors duration-150 ease-out hover:bg-danger/10 hover:text-danger"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </li>
  );
}

export function AppShell() {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const toast = useToast();

  const [chats, setChats] = useState<Chat[] | null>(null);
  const [chatsError, setChatsError] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawer = usePresence(drawerOpen, 180);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameBusyId, setRenameBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Chat | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const loadChats = useCallback(async (signal?: AbortSignal) => {
    try {
      const { chats: list } = await api.listChats(signal);
      setChats(list);
      setChatsError(false);
    } catch {
      if (signal?.aborted) return;
      setChats([]);
      setChatsError(true);
    }
  }, []);

  useEffect(() => {
    const ac = new AbortController();
    loadChats(ac.signal);
    return () => ac.abort();
  }, [loadChats, location.pathname]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  const startNewChat = () => {
    setDrawerOpen(false);
    navigate('/chat', { state: { freshChat: Date.now() } });
  };

  const commitRename = async (id: string, title: string) => {
    setRenameBusyId(id);
    try {
      const { chat: updated } = await api.updateChat(id, title);
      setChats((prev) =>
        prev ? prev.map((c) => (c.id === updated.id ? { ...c, title: updated.title } : c)) : prev,
      );
      toast.push('Диалог переименован.', 'success');
    } catch (err) {
      toast.push(messageForError(err), 'error');
    } finally {
      setRenameBusyId(null);
      setRenamingId((current) => (current === id ? null : current));
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget || deleteBusy) return;
    setDeleteBusy(true);
    try {
      await api.deleteChat(deleteTarget.id);
      setChats((prev) => (prev ? prev.filter((c) => c.id !== deleteTarget.id) : prev));
      if (location.pathname === `/chat/${deleteTarget.id}`) navigate('/chat');
      setDeleteTarget(null);
      toast.push('Диалог удалён.', 'success');
    } catch (err) {
      toast.push(messageForError(err), 'error');
    } finally {
      setDeleteBusy(false);
    }
  };

  const applyChatTitle = useCallback((id: string, title: string) => {
    setChats((prev) =>
      prev ? prev.map((c) => (c.id === id && c.title !== title ? { ...c, title } : c)) : prev,
    );
  }, []);

  const outletContext = useMemo<ShellContext>(
    () => ({ chats, applyChatTitle }),
    [chats, applyChatTitle],
  );

  const displayName = user?.display_name?.trim() || user?.username || '';
  const avatarInitial = (displayName[0] ?? '?').toUpperCase();

  const sidebar = (
    <div className="flex h-full min-h-0 flex-col gap-3 p-3">
      <div className="flex items-center justify-between px-1.5 py-1.5">
        <BrandLockup onNavigate={() => setDrawerOpen(false)} />
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          aria-label="Закрыть меню"
          className="flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground transition-colors duration-150 ease-out hover:bg-muted hover:text-foreground md:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <button
        type="button"
        onClick={startNewChat}
        className="inline-flex w-fit shrink-0 items-center gap-1.5 self-start rounded-md px-2 py-1.5 text-left text-xs font-medium text-muted-foreground transition-colors duration-150 ease-out hover:bg-muted/70 hover:text-foreground active:bg-muted"
      >
        <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Новый диалог
      </button>

      <nav aria-label="Диалоги" className="scrollbar-slim min-h-0 flex-1 overflow-y-auto px-0.5">
        <p className="px-2 pb-1 pt-2 text-xs font-medium text-muted-foreground">Диалоги</p>
        {chatsError ? (
          <div className="px-2 py-1">
            <p className="text-xs text-muted-foreground">Не удалось загрузить диалоги.</p>
            <button
              type="button"
              onClick={() => loadChats()}
              className="mt-1 text-xs font-medium text-accent transition-colors hover:underline"
            >
              Повторить
            </button>
          </div>
        ) : (
          <ChatList
            chats={chats}
            renamingId={renamingId}
            renameBusyId={renameBusyId}
            onNavigate={() => setDrawerOpen(false)}
            onStartRename={(chat) => setRenamingId(chat.id)}
            onRenameCommit={commitRename}
            onRenameCancel={() => setRenamingId(null)}
            onDelete={setDeleteTarget}
          />
        )}
      </nav>

      <div className="border-t border-border pt-3">
        <div className="flex items-center gap-2.5 rounded-lg px-1.5 py-1.5 transition-colors duration-150 ease-out">
          {user?.avatar ? (
            <img
              src={user.avatar}
              alt=""
              className="h-8 w-8 shrink-0 rounded-full border border-border object-cover"
            />
          ) : (
            <span
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold"
              aria-hidden="true"
            >
              {avatarInitial}
            </span>
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{displayName}</span>
            <span className="block truncate text-xs text-muted-foreground">
              {user?.role === 'admin' ? 'Администратор' : 'Пользователь'}
            </span>
          </span>
          <button
            type="button"
            onClick={() => {
              setDrawerOpen(false);
              setSettingsOpen(true);
            }}
            aria-label="Настройки"
            title="Настройки"
            className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors duration-150 ease-out hover:bg-muted hover:text-foreground"
          >
            <Settings className="h-5 w-5" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex h-dvh min-h-0">
      {}
      <aside className="hidden w-72 shrink-0 border-r border-border bg-card/40 md:block">{sidebar}</aside>

      {}
      {drawer.mounted && (
        <div
          className={cn('fixed inset-0 z-50 md:hidden', !drawerOpen && 'pointer-events-none')}
          role="dialog"
          aria-modal="true"
          aria-label="Меню"
        >
          <div
            className={cn(
              'absolute inset-0 bg-black/50 transition-opacity duration-150 ease-out',
              drawer.visible ? 'opacity-100' : 'opacity-0',
            )}
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <div
            className={cn(
              'absolute left-0 top-0 h-full w-72 max-w-[85vw] border-r border-border bg-card',
              'will-change-transform transition-transform duration-200 ease-out',
              drawer.visible ? 'translate-x-0' : '-translate-x-full',
            )}
          >
            {sidebar}
          </div>
        </div>
      )}

      {}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-2 border-b border-border px-3.5 py-2.5 md:hidden">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Открыть меню"
            aria-expanded={drawerOpen}
            className="flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <Menu className="h-5 w-5" />
          </button>
          <BrandLockup />
        </header>
        <main className="flex min-h-0 flex-1 flex-col">
          <Outlet context={outletContext} />
        </main>
      </div>

      <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />

      {}
      <Modal
        open={deleteTarget !== null}
        onClose={() => {
          if (!deleteBusy) setDeleteTarget(null);
        }}
        title="Удалить диалог?"
        description={
          deleteTarget
            ? `«${deleteTarget.title || 'Без названия'}» будет удалён вместе со всеми сообщениями.`
            : undefined
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleteTarget(null)} disabled={deleteBusy}>
              Отмена
            </Button>
            <Button variant="danger" onClick={confirmDelete} disabled={deleteBusy}>
              {deleteBusy ? <Spinner /> : <Trash2 className="h-4 w-4" aria-hidden="true" />}
              Удалить
            </Button>
          </>
        }
      />
    </div>
  );
}
