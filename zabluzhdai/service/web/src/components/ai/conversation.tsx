import { useEffect, useRef, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function Conversation({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const reduce =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const id = requestAnimationFrame(() => {
      el.scrollTo({ top: el.scrollHeight, behavior: reduce ? 'auto' : 'smooth' });
    });
    return () => cancelAnimationFrame(id);
  }, [children]);

  return (
    <div
      ref={ref}
      role="log"
      aria-live="polite"
      aria-label="Лента диалога"
      className={cn('scrollbar-slim flex flex-col gap-5 overflow-y-auto px-4 py-5 sm:px-6', className)}
    >
      {children}
    </div>
  );
}

export function ConversationContent({ children }: { children: ReactNode }) {
  return <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">{children}</div>;
}
