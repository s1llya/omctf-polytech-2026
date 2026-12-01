import { Link } from 'react-router-dom';
import { cn } from '@/lib/utils';

export function BrandMark({ className, size = 28 }: { className?: string; size?: number }) {
  return (
    <svg
      viewBox="0 0 32 32"
      width={size}
      height={size}
      className={className}
      role="img"
      aria-label="Логотип Заблужд.AI"
    >
      <rect x="2" y="2" width="26" height="26" rx="7.5" fill="none" stroke="currentColor" strokeWidth="2.5" />
      <path
        d="M15 8.4C16.1 12.4 17.6 13.9 21.5 15C17.6 16.1 16.1 17.6 15 21.6C13.9 17.6 12.4 16.1 8.5 15C12.4 13.9 13.9 12.4 15 8.4Z"
        fill="currentColor"
      />
    </svg>
  );
}

export function BrandLockup({
  to = '/chat',
  onNavigate,
  className,
}: {
  to?: string;
  onNavigate?: () => void;
  className?: string;
}) {
  return (
    <Link
      to={to}
      onClick={onNavigate}
      className={cn('flex items-center gap-3 rounded-lg p-1 text-foreground', className)}
      aria-label="Заблужд.AI"
    >
      <BrandMark size={34} />
      <span className="text-lg font-semibold tracking-tight">Заблужд.AI</span>
    </Link>
  );
}
