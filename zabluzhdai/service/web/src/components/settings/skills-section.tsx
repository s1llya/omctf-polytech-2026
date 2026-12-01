import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, Puzzle, RefreshCw, Trash2, Upload } from 'lucide-react';
import { api, messageForError } from '@/lib/api';
import type { Skill } from '@/lib/types';
import { cn, formatDateTime } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
  Banner,
  ConfirmButton,
  EmptyState,
  LoadingBlock,
  Spinner,
  useToast,
} from '@/components/ui/feedback';

function readFileBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('read_failed'));
    reader.readAsDataURL(file);
  });
}

export function SkillsSection() {
  const toast = useToast();

  const [skills, setSkills] = useState<Skill[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const { skills: list } = await api.listSkills(signal);
      setSkills(list);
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

  const upload = async (file: File) => {
    if (busy) return;
    setBusy(true);
    try {
      const dataBase64 = await readFileBase64(file);
      const { skill } = await api.addSkill({ filename: file.name, dataBase64 });
      setSkills((prev) => (prev ? [skill, ...prev.filter((s) => s.id !== skill.id)] : [skill]));
      toast.push(`Скилл «${skill.name}» загружен.`, 'success');
    } catch (err) {
      toast.push(messageForError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    try {
      await api.deleteSkill(id);
      setSkills((prev) => (prev ? prev.filter((s) => s.id !== id) : prev));
      setPreviewId((p) => (p === id ? null : p));
      toast.push('Скилл удалён.', 'success');
    } catch (err) {
      toast.push(messageForError(err), 'error');
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <section aria-labelledby="skills-list-title" className="flex min-h-0 flex-1 flex-col">
        <div className="flex shrink-0 items-center justify-between gap-3">
          <h3 id="skills-list-title" className="text-sm font-semibold">
            Загруженные скиллы
          </h3>
          <div className="flex items-center gap-1.5">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => load()}
              aria-label="Обновить список скиллов"
              title="Обновить"
              className="text-muted-foreground"
            >
              <RefreshCw className="h-4 w-4" />
            </Button>
            <Button
              variant="outline"
              size="icon"
              onClick={() => fileRef.current?.click()}
              disabled={busy}
              aria-label="Загрузить скилл"
              title="Загрузить скилл"
            >
              {busy ? <Spinner label="Загрузка скилла" /> : <Upload className="h-4 w-4" />}
            </Button>
          </div>
        </div>

        <input
          ref={fileRef}
          type="file"
          accept=".zip,.md,application/zip,text/markdown"
          className="sr-only"
          tabIndex={-1}
          onChange={(e) => {
            const picked = e.target.files?.[0];
            e.target.value = '';
            if (picked) void upload(picked);
          }}
        />

        {error && (
          <div className="mt-3 shrink-0">
            <Banner tone="error">{error}</Banner>
          </div>
        )}

        <div className="mt-3 min-h-0 flex-1">
          {skills === null && !error ? (
            <div className="flex h-full items-center justify-center">
              <div className="w-full max-w-xs">
                <LoadingBlock lines={2} label="Загрузка скиллов" />
              </div>
            </div>
          ) : skills && skills.length === 0 ? (
            <div className="flex h-full items-center justify-center">
              <EmptyState
                icon={<Puzzle className="h-6 w-6" />}
                title="Скиллов пока нет"
                description="Загрузите .zip с SKILL.md внутри или одиночный файл SKILL.md."
              />
            </div>
          ) : (
            <ul className="scrollbar-slim h-full space-y-2 overflow-y-auto pr-1">
              {skills?.map((s) => {
                const expanded = previewId === s.id;
                return (
                  <li
                    key={s.id}
                    className="rounded-lg border border-border px-3 py-2.5 transition-colors duration-150 ease-out hover:bg-muted/30"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{s.name}</p>
                        {s.description && (
                          <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{s.description}</p>
                        )}
                      </div>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        файлов: {s.files?.length ?? 0}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-3">
                      <span className="truncate text-xs text-muted-foreground">
                        создан {formatDateTime(s.created_at)}
                      </span>
                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setPreviewId(expanded ? null : s.id)}
                          aria-expanded={expanded}
                        >
                          <ChevronDown
                            className={cn(
                              'h-3.5 w-3.5 transition-transform duration-150 ease-out',
                              expanded && 'rotate-180',
                            )}
                            aria-hidden="true"
                          />
                          SKILL.md
                        </Button>
                        <ConfirmButton
                          onConfirm={() => remove(s.id)}
                          confirmLabel="Удалить"
                          title="Удалить скилл?"
                          description={`«${s.name}» станет недоступен агенту.`}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Удалить
                        </ConfirmButton>
                      </div>
                    </div>
                    {expanded && (
                      <pre className="scrollbar-slim mt-3 max-h-64 animate-fade-in overflow-auto whitespace-pre-wrap rounded-md border border-border bg-background p-3 font-mono text-xs text-muted-foreground">
                        {s.content || '— пусто —'}
                      </pre>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
