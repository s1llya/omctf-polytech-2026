import { Sparkles } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function Message({ from, children }: { from: 'user' | 'assistant'; children: ReactNode }) {
  const isUser = from === 'user';
  if (isUser) {
    return (
      <article className="flex animate-fade-up justify-end" aria-label="Ваше сообщение">
        <div className="max-w-[92%] space-y-2 rounded-[14px] bg-muted px-3.5 py-2.5 text-sm leading-relaxed sm:max-w-[80%]">
          {children}
        </div>
      </article>
    );
  }
  return (
    <article className="flex animate-fade-up items-start gap-3" aria-label="Ответ ББМ">
      <MessageAvatar from="assistant" />
      <div className="min-w-0 flex-1 pt-0.5 text-sm leading-relaxed">{children}</div>
    </article>
  );
}

export function MessageAvatar({ from }: { from: 'user' | 'assistant' }) {
  const isUser = from === 'user';
  return (
    <span
      className={cn(
        'flex h-7 w-7 shrink-0 items-center justify-center rounded-full',
        isUser ? 'bg-muted text-foreground' : 'bg-accent/10 text-accent',
      )}
      aria-hidden="true"
    >
      <Sparkles className="h-3.5 w-3.5" />
    </span>
  );
}

export function Response({ children }: { children: string }) {
  const blocks = splitBlocks(children);
  return (
    <div className="space-y-2.5 [overflow-wrap:anywhere]">
      {blocks.map((b, i) =>
        b.type === 'code' ? (
          <pre
            key={i}
            className="scrollbar-slim overflow-x-auto rounded-lg border border-border bg-muted/50 p-3 font-mono text-xs"
          >
            <code>{b.text}</code>
          </pre>
        ) : (
          <p key={i} className="whitespace-pre-wrap">
            {renderInline(b.text)}
          </p>
        ),
      )}
    </div>
  );
}

interface Block {
  type: 'text' | 'code';
  text: string;
}

function splitBlocks(input: string): Block[] {
  const parts: Block[] = [];
  const fence = /```[a-zA-Z0-9_-]*\n([\s\S]*?)```/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = fence.exec(input))) {
    if (m.index > last) parts.push({ type: 'text', text: input.slice(last, m.index).trim() });
    parts.push({ type: 'code', text: m[1].trimEnd() });
    last = m.index + m[0].length;
  }
  if (last < input.length) parts.push({ type: 'text', text: input.slice(last).trim() });
  return parts.filter((p) => p.text.length > 0);
}

function renderInline(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let key = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) nodes.push(text.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith('**')) {
      nodes.push(
        <strong key={key++} className="font-semibold">
          {tok.slice(2, -2)}
        </strong>,
      );
    } else {
      nodes.push(
        <code key={key++} className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]">
          {tok.slice(1, -1)}
        </code>,
      );
    }
    last = m.index + tok.length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}
