import { cn } from '@/lib/utils';

export function AiLoader({ label = 'ББМ печатает', className }: { label?: string; className?: string }) {
  return (
    <div className={cn('flex items-center gap-1.5', className)} role="status" aria-label={label}>
      <span className="sr-only">{label}…</span>
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          aria-hidden="true"
          className="h-1.5 w-1.5 animate-typing rounded-full bg-muted-foreground"
          style={{ animationDelay: `${i * 0.15}s` }}
        />
      ))}
    </div>
  );
}
