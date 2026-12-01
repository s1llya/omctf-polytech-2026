import { useEffect, useRef, type KeyboardEvent } from 'react';
import { ArrowUp, Paperclip, X } from 'lucide-react';
import type { Attachment } from '@/lib/types';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/feedback';

export function PromptInput({
  value,
  onChange,
  onSubmit,
  onAttachFiles,
  onRemoveAttachment,
  attachments,
  busy,
  disabled,
  placeholder = 'Спросите ББМ…',
}: {
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  onAttachFiles: (files: File[]) => void;
  onRemoveAttachment: (index: number) => void;
  attachments: Attachment[];
  busy?: boolean;
  disabled?: boolean;
  placeholder?: string;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const areaRef = useRef<HTMLTextAreaElement>(null);

  const canSend = (value.trim().length > 0 || attachments.length > 0) && !busy && !disabled;

  useEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [value]);

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (canSend) onSubmit();
    }
  };

  const pickFiles = () => fileRef.current?.click();

  return (
    <div
      className={cn(
        'rounded-[18px] bg-muted/50 transition-colors duration-150 ease-out',
        'hover:bg-muted/60 focus-within:bg-muted/70',
      )}
    >
      {attachments.length > 0 && (
        <ul className="flex flex-wrap gap-2 px-3 pt-3" aria-label="Прикреплённые изображения">
          {attachments.map((a, i) => (
            <li key={`${a.name ?? 'img'}-${i}`} className="relative">
              <img
                src={a.dataUrl}
                alt={a.name ?? `Изображение ${i + 1}`}
                className="h-16 w-16 rounded-lg border border-border object-cover"
              />
              <button
                type="button"
                onClick={() => onRemoveAttachment(i)}
                aria-label={`Удалить изображение ${i + 1}`}
                className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full border border-border bg-card text-muted-foreground transition-colors hover:text-foreground"
              >
                <X className="h-3 w-3" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <label className="sr-only" htmlFor="bbm-prompt">
        Поле ввода сообщения
      </label>
      <div className="flex items-end gap-1 p-2">
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            const files = e.target.files ? Array.from(e.target.files) : [];
            if (files.length > 0) onAttachFiles(files);
            e.target.value = '';
          }}
        />
        <Button
          variant="ghost"
          size="icon"
          onClick={pickFiles}
          aria-label="Прикрепить изображение"
          title="Прикрепить изображение"
          disabled={disabled || busy}
          className="h-10 w-10 shrink-0 text-muted-foreground"
        >
          <Paperclip className="h-4 w-4" />
        </Button>
        <textarea
          id="bbm-prompt"
          ref={areaRef}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKeyDown}
          rows={1}
          disabled={disabled}
          placeholder={placeholder}
          className="max-h-40 min-h-[2.5rem] min-w-0 flex-1 resize-none bg-transparent px-1.5 py-2.5 text-sm leading-relaxed outline-none placeholder:text-muted-foreground disabled:opacity-60"
        />
        <Button
          size="icon"
          onClick={onSubmit}
          disabled={!canSend}
          aria-label="Отправить сообщение"
          className="h-10 w-10 shrink-0 rounded-full"
        >
          {busy ? <Spinner label="Отправка" /> : <ArrowUp className="h-5 w-5" />}
        </Button>
      </div>
    </div>
  );
}
