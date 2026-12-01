import { useCallback, useEffect, useState } from 'react';
import { Gift, RefreshCw } from 'lucide-react';
import { api, messageForError } from '@/lib/api';
import type { Usage, UsageReset, UsageWindow } from '@/lib/types';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Banner, LoadingBlock, Spinner, useToast } from '@/components/ui/feedback';

export function UsageSection() {
  const [usage, setUsage] = useState<Usage | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const data = await api.getUsage(signal);
      setUsage(data);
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

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center justify-between gap-3">
        <h3 className="text-sm font-semibold">Лимиты запросов</h3>
        <Button
          variant="ghost"
          size="icon"
          onClick={() => load()}
          aria-label="Обновить лимиты"
          title="Обновить"
          className="text-muted-foreground"
        >
          <RefreshCw className="h-4 w-4" />
        </Button>
      </div>

      {error && (
        <div className="mt-3 shrink-0">
          <Banner tone="error">{error}</Banner>
        </div>
      )}

      {usage ? (
        <>
          <div className="grid gap-2.5 pt-2.5 sm:min-h-0 sm:flex-1 sm:grid-cols-2 sm:gap-3 sm:pt-3">
            <UsageCard title="5-часовой" data={usage.fiveHour} />
            <UsageCard title="Недельный" data={usage.weekly} />
          </div>
          {usage.reset && <ResetCard reset={usage.reset} onRefresh={load} />}
        </>
      ) : (
        !error && (
          <div className="flex min-h-0 flex-1 items-center justify-center pt-3">
            <div className="w-full max-w-xs">
              <LoadingBlock lines={3} label="Загрузка лимитов" />
            </div>
          </div>
        )
      )}
    </div>
  );
}

function ResetCard({ reset, onRefresh }: { reset: UsageReset; onRefresh: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();

  const expires = formatDate(reset.expiresAt);
  const usedAt = formatDate(reset.usedAt);
  const expired = !reset.used && !reset.available && isPast(reset.expiresAt);

  const activate = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.resetUsage();
      await onRefresh();
      toast.push('Лимиты сброшены.', 'success');
    } catch (err) {
      setError(messageForError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-labelledby="usage-reset-title"
      className="shrink-0 pt-2.5 sm:pt-3"
    >
      <div className="rounded-xl border border-border bg-muted/20 p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
          <div className="min-w-0">
            <h4 id="usage-reset-title" className="flex items-center gap-2 text-sm font-semibold">
              <Gift className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              {reset.title || 'Сброс лимитов от дядюшки Джузеппе'}
            </h4>

            {reset.used ? (
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                {usedAt ? `Сброс уже использован ${usedAt}` : 'Сброс уже использован'}
              </p>
            ) : reset.available ? (
              <>
                <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                  Один единовременный сброс лимитов. Действует две недели.
                </p>
                {expires && (
                  <p className="mt-1 text-xs text-muted-foreground">Действует до {expires}</p>
                )}
              </>
            ) : (
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                {expired ? 'Срок действия сброса истёк' : 'Сброс сейчас недоступен'}
                {expired && expires ? ` — он действовал до ${expires}` : ''}
              </p>
            )}
          </div>

          {reset.available && !reset.used && (
            <div className="shrink-0">
              <Button onClick={activate} disabled={busy}>
                {busy && <Spinner />}
                Активировать
              </Button>
            </div>
          )}
        </div>

        {error && (
          <div className="mt-3">
            <Banner tone="error">{error}</Banner>
          </div>
        )}
      </div>
    </section>
  );
}

function UsageCard({ title, data }: { title: string; data: UsageWindow | undefined }) {
  const percent = percentOf(data);
  const danger = percent >= 90;

  return (
    <section className="flex min-h-[12rem] flex-col items-center justify-center gap-2.5 rounded-xl border border-border bg-muted/20 p-4 text-center sm:min-h-0 sm:gap-4 sm:p-6">
      <h4 className="text-sm font-semibold">{title}</h4>
      <UsageRing percent={percent} danger={danger} label={title} />
      <p className="text-xs leading-relaxed text-muted-foreground">
        Сброс: {resetIn(data?.resetAt)}
      </p>
    </section>
  );
}

function UsageRing({
  percent,
  danger,
  label,
}: {
  percent: number;
  danger: boolean;
  label: string;
}) {
  const clamped = Math.min(100, Math.max(0, percent));
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const [filled, setFilled] = useState(0);

  useEffect(() => {
    const raf = requestAnimationFrame(() => setFilled(clamped));
    return () => cancelAnimationFrame(raf);
  }, [clamped]);

  return (
    <div
      className="relative h-28 w-28 shrink-0 sm:h-44 sm:w-44"
      role="img"
      aria-label={`${label}: лимит занят на ${Math.round(clamped)}%`}
    >
      <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="60" cy="60" r={radius} fill="none" strokeWidth="9" className="stroke-muted" />
        <circle
          cx="60"
          cy="60"
          r={radius}
          fill="none"
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={`${(filled / 100) * circumference} ${circumference}`}
          className={cn(
            'transition-[stroke-dasharray,stroke] duration-700 ease-out',
            danger ? 'stroke-danger' : 'stroke-accent',
          )}
        />
      </svg>
      <span
        className={cn(
          'absolute inset-0 flex items-center justify-center text-3xl font-semibold tabular-nums tracking-tight sm:text-4xl',
          danger && 'text-danger',
        )}
      >
        {Math.round(clamped)}%
      </span>
    </div>
  );
}

function percentOf(data: UsageWindow | undefined): number {
  if (!data || !Number.isFinite(data.limit) || data.limit <= 0) return 0;
  const used = Number.isFinite(data.used) ? data.used : 0;
  return Math.min(100, Math.max(0, (used / data.limit) * 100));
}

function parseReset(value: string | number | undefined): Date | null {
  if (value === undefined || value === null || value === '') return null;
  let date: Date;
  if (typeof value === 'number') {
    date = new Date(value < 1e12 ? value * 1000 : value);
  } else {
    const raw = value.replace(' ', 'T');
    const hasZone = /[zZ]|[+-]\d{2}:?\d{2}$/.test(raw);
    date = new Date(hasZone ? raw : `${raw}Z`);
  }
  return Number.isNaN(date.getTime()) ? null : date;
}

function resetIn(value: string | number | undefined): string {
  const date = parseReset(value);
  if (!date) return value === undefined || value === null || value === '' ? '—' : String(value);
  const diff = date.getTime() - Date.now();
  if (diff <= 0) return 'сейчас';
  const minutes = Math.round(diff / 60000);
  if (minutes < 1) return 'меньше минуты';
  if (minutes < 60) return `через ${minutes} мин`;
  const hours = Math.floor(minutes / 60);
  const remMinutes = minutes % 60;
  if (hours < 24) return remMinutes ? `через ${hours} ч ${remMinutes} мин` : `через ${hours} ч`;
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return remHours ? `через ${days} д ${remHours} ч` : `через ${days} д`;
}

function isPast(value: string | null | undefined): boolean {
  const date = parseReset(value ?? undefined);
  return date ? date.getTime() <= Date.now() : false;
}

function formatDate(value: string | null | undefined): string | null {
  const date = parseReset(value ?? undefined);
  if (!date) return null;
  return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })
    .format(date)
    .replace(/\s*г\.$/, '');
}
