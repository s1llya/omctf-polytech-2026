import { Moon, Sun } from 'lucide-react';
import { useTheme, type Theme } from '@/lib/theme';
import { cn } from '@/lib/utils';

const OPTIONS: { value: Theme; label: string; icon: typeof Moon }[] = [
  { value: 'dark', label: 'Тёмная', icon: Moon },
  { value: 'light', label: 'Светлая', icon: Sun },
];

export function ThemeSwitch() {
  const { theme, setTheme } = useTheme();
  return (
    <div
      role="radiogroup"
      aria-label="Тема оформления"
      className="inline-flex rounded-lg border border-border bg-muted/50 p-0.5"
    >
      {OPTIONS.map((o) => {
        const Icon = o.icon;
        const selected = theme === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => setTheme(o.value)}
            className={cn(
              'flex items-center gap-1.5 rounded-[7px] px-3 py-1.5 text-sm font-medium',
              'transition-[background-color,color,box-shadow] duration-150 ease-out active:scale-[0.98]',
              selected
                ? 'bg-card text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
