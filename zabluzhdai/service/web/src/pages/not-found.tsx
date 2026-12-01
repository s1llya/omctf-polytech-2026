import { Link } from 'react-router-dom';
import { BrandMark } from '@/components/layout/brand';

export default function NotFoundPage() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-3 px-6 py-16 text-center">
      <BrandMark size={36} className="text-muted-foreground" />
      <p className="text-xs font-medium text-muted-foreground">Ошибка 404</p>
      <h1 className="text-xl font-semibold">Страница не найдена</h1>
      <p className="max-w-sm text-sm text-muted-foreground">
        Возможно, ссылка устарела. Вернитесь к диалогу с ББМ — она уже готова отвечать.
      </p>
      <Link
        to="/chat"
        className="mt-2 inline-flex h-9 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:opacity-90"
      >
        Вернуться в чат
      </Link>
    </div>
  );
}
