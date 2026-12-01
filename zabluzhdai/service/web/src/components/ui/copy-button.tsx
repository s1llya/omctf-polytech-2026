import { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { copyText } from '@/lib/clipboard';
import { cn } from '@/lib/utils';
import { Button } from './button';

export function CopyButton({
  value,
  label = 'Копировать',
  size = 'sm',
  variant = 'outline',
  hint = false,
}: {
  value: string;
  label?: string;
  size?: 'sm' | 'icon';
  variant?: 'outline' | 'ghost' | 'secondary';
  hint?: boolean;
}) {
  const [done, setDone] = useState(false);
  const timer = useRef<number>();

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const copy = async () => {
    await copyText(value);
    setDone(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setDone(false), hint ? 1500 : 1600);
  };

  return (
    <span className="relative inline-flex">
      <Button
        variant={variant}
        size={size}
        onClick={copy}
        aria-label={hint ? label : done ? 'Скопировано' : label}
        title={label}
        className={cn(size === 'icon' && 'h-8 w-8')}
      >
        {done ? (
          <Check className="h-3.5 w-3.5 animate-pop-in text-ok" />
        ) : (
          <Copy className="h-3.5 w-3.5" />
        )}
        {size !== 'icon' && (done ? 'Скопировано' : label)}
      </Button>
      {hint && done && (
        <span
          role="status"
          className="pointer-events-none absolute left-full top-1/2 z-10 ml-1.5 -translate-y-1/2 animate-fade-in whitespace-nowrap rounded-md border border-border bg-card px-1.5 py-0.5 text-xs font-medium text-muted-foreground shadow-sm"
        >
          Скопировано
        </span>
      )}
    </span>
  );
}
