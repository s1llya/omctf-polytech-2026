import { useRef, useState, type FormEvent } from 'react';
import { ImagePlus, LogOut, Save, Trash2 } from 'lucide-react';
import { api, messageForError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import { Banner, Spinner, useToast } from '@/components/ui/feedback';
import { ThemeSwitch } from '@/components/layout/theme-toggle';

const MAX_AVATAR_BYTES = 300 * 1024;
const MAX_AVATAR_CHARS = 400_000;

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('read_failed'));
    reader.readAsDataURL(file);
  });
}

function SectionHeading({
  id,
  title,
  description,
}: {
  id: string;
  title: string;
  description: string;
}) {
  return (
    <div>
      <h3 id={id} className="text-sm font-semibold">
        {title}
      </h3>
      <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{description}</p>
    </div>
  );
}

export function AccountSection({ onLogout }: { onLogout: () => void }) {
  const { user, applyUser } = useAuth();
  const toast = useToast();

  const [displayName, setDisplayName] = useState(user?.display_name ?? '');
  const [nameBusy, setNameBusy] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const username = user?.username ?? '';
  const savedName = user?.display_name ?? '';
  const nameChanged = displayName.trim() !== savedName;
  const initial = ((savedName.trim() || username || '?')[0] ?? '?').toUpperCase();

  const saveName = async (e: FormEvent) => {
    e.preventDefault();
    if (nameBusy) return;
    setNameBusy(true);
    setError(null);
    try {
      const { user: updated } = await api.updateMe({ displayName: displayName.trim() });
      applyUser(updated);
      toast.push('Имя сохранено.', 'success');
    } catch (err) {
      setError(messageForError(err));
    } finally {
      setNameBusy(false);
    }
  };

  const onAvatarPicked = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      toast.push('Выберите файл изображения.', 'error');
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      toast.push('Файл больше 300 КБ — выберите изображение поменьше.', 'error');
      return;
    }
    setAvatarBusy(true);
    try {
      const dataUrl = await readAsDataUrl(file);
      if (!dataUrl.startsWith('data:image/') || dataUrl.length > MAX_AVATAR_CHARS) {
        toast.push('Изображение слишком большое — сократите его до ~300 КБ.', 'error');
        return;
      }
      const { user: updated } = await api.updateMe({ avatar: dataUrl });
      applyUser(updated);
      toast.push('Аватар обновлён.', 'success');
    } catch (err) {
      toast.push(messageForError(err), 'error');
    } finally {
      setAvatarBusy(false);
    }
  };

  const removeAvatar = async () => {
    if (avatarBusy || !user?.avatar) return;
    setAvatarBusy(true);
    try {
      const { user: updated } = await api.updateMe({ avatar: '' });
      applyUser(updated);
      toast.push('Аватар удалён.', 'success');
    } catch (err) {
      toast.push(messageForError(err), 'error');
    } finally {
      setAvatarBusy(false);
    }
  };

  return (
    <div className="flex flex-col pb-1">
      {}
      <section aria-labelledby="account-profile-title" className="space-y-4">
        <SectionHeading
          id="account-profile-title"
          title="Профиль"
          description="Аватар и отображаемое имя — так вас видят интерфейс и списки."
        />

        <div className="flex flex-wrap items-center gap-4">
          {user?.avatar ? (
            <img
              src={user.avatar}
              alt="Текущий аватар"
              className="h-14 w-14 shrink-0 rounded-full border border-border object-cover"
            />
          ) : (
            <span
              className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-muted text-lg font-semibold"
              aria-hidden="true"
            >
              {initial}
            </span>
          )}
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{savedName.trim() || username}</p>
            <p className="truncate text-xs text-muted-foreground">@{username}</p>
          </div>
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <Button
              variant="outline"
              size="sm"
              onClick={() => fileRef.current?.click()}
              disabled={avatarBusy}
            >
              {avatarBusy ? <Spinner label="Сохранение аватара" /> : <ImagePlus className="h-4 w-4" aria-hidden="true" />}
              Загрузить фото
            </Button>
            {user?.avatar && (
              <Button
                variant="ghost"
                size="sm"
                onClick={removeAvatar}
                disabled={avatarBusy}
                className="text-muted-foreground hover:text-danger"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Удалить
              </Button>
            )}
          </div>
        </div>

        <form onSubmit={saveName} noValidate>
          {error && (
            <div className="mb-3">
              <Banner tone="error">{error}</Banner>
            </div>
          )}
          <Label htmlFor="account-display-name">Отображаемое имя</Label>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Input
              id="account-display-name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={64}
              placeholder={username}
              className="sm:max-w-xs"
            />
            <Button
              type="submit"
              size="icon"
              aria-label="Сохранить"
              title="Сохранить"
              disabled={nameBusy || !nameChanged}
            >
              {nameBusy ? <Spinner /> : <Save className="h-4 w-4" aria-hidden="true" />}
            </Button>
          </div>
        </form>

        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="sr-only"
          tabIndex={-1}
          onChange={(e) => {
            const picked = e.target.files?.[0];
            e.target.value = '';
            if (picked) void onAvatarPicked(picked);
          }}
        />
      </section>

      {}
      <section
        aria-label="Тема оформления"
        className="mt-5 space-y-4 border-t border-border pt-5"
      >
        <div className="flex flex-wrap items-center gap-4">
          <div className="min-w-0">
            <p className="text-sm font-medium">Тема оформления</p>
            <p className="mt-0.5 text-xs text-muted-foreground">По умолчанию используется тёмная.</p>
          </div>
          <ThemeSwitch />
        </div>
      </section>

      {}
      <section
        aria-labelledby="account-session-title"
        className="mt-5 space-y-4 border-t border-border pt-5"
      >
        <SectionHeading
          id="account-session-title"
          title="Сессия"
          description="Текущая учётная запись и завершение работы."
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{username}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Роль: {user?.role === 'admin' ? 'Администратор' : 'Пользователь'}
            </p>
          </div>
          <Button
            variant="outline"
            size="md"
            onClick={onLogout}
            className="border-danger/40 text-danger hover:bg-danger/10 hover:text-danger"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Выйти из аккаунта
          </Button>
        </div>
      </section>
    </div>
  );
}
