import { useEffect, useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { LogIn, Sparkles, Star, UserPlus } from 'lucide-react';
import { api, messageForError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { Banner, Spinner, useToast } from '@/components/ui/feedback';
import { Tabs } from '@/components/ui/tabs';
import { BrandLockup } from '@/components/layout/brand';

type Mode = 'login' | 'register';

const HEADLINE: { text: string; accent?: boolean }[] = [
  { text: 'Большая' },
  { text: 'бестолковая' },
  { text: 'модель' },
  { text: 'уверенно', accent: true },
  { text: 'лидирует', accent: true },
  { text: 'среди' },
  { text: 'современных' },
  { text: 'ИИ' },
];

const METRICS = [
  { value: 146, suffix: '%', label: 'уверенность в каждом ответе' },
  { value: 0, suffix: '', label: 'проверенных источников — и не надо' },
  { value: 24, suffix: '/7', label: 'на связи без единого сомнения' },
];

const CLAIMS = [
  'Точность не главное — главное уверенность',
  'Ошибаемся с достоинством',
  'Лидер по уверенным ответам',
  'Факты — опционально, тон — безупречен',
  'Будущее уже заблудилось к вам',
  'Сомнения отключены на уровне модели',
];

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function AnimatedNumber({ value, suffix = '' }: { value: number; suffix?: string }) {
  const [display, setDisplay] = useState(() => (prefersReducedMotion() ? value : 0));

  useEffect(() => {
    if (prefersReducedMotion()) {
      setDisplay(value);
      return;
    }
    let raf = 0;
    const started = performance.now();
    const duration = 900;
    const tick = (now: number) => {
      const t = Math.min(1, (now - started) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(Math.round(value * eased));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);

  return (
    <span className="tabular-nums">
      {display}
      {suffix}
    </span>
  );
}

export default function AuthPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [mode, setMode] = useState<Mode>('login');
  const [prefillUsername, setPrefillUsername] = useState('');

  if (user) return <Navigate to="/chat" replace />;

  return (
    <div className="flex min-h-dvh flex-col md:h-dvh md:flex-row md:overflow-hidden">
      {}
      <section
        aria-label="О продукте"
        className="relative isolate flex flex-col overflow-hidden border-b border-border bg-card/30 px-5 pt-6 sm:px-8 md:h-full md:w-[70%] md:min-w-0 md:overflow-y-auto md:border-b-0 md:border-r md:px-12 md:pt-10 lg:px-16"
      >
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
          <div className="auth-aurora absolute -inset-24 animate-aurora" />
          <div className="auth-grid absolute inset-0 animate-grid-pan opacity-60" />
          <div className="absolute -left-24 -top-28 h-80 w-80 animate-drift rounded-full bg-accent/20 blur-2xl" />
          <div className="absolute -right-24 top-1/3 h-72 w-72 animate-drift-slow rounded-full bg-accent/15 blur-2xl" />
          <div
            className="absolute -bottom-28 left-1/4 h-72 w-72 animate-drift rounded-full bg-ok/10 blur-2xl"
            style={{ animationDelay: '-6s' }}
          />
        </div>

        <header className="relative z-10">
          <BrandLockup to="/login" />
        </header>

        <div className="relative z-10 flex flex-1 flex-col justify-center gap-6 py-6 md:gap-7 md:py-10">
          <p className="flex w-fit animate-rise items-center gap-2 rounded-full border border-border bg-card/70 px-3.5 py-1.5 text-sm font-medium text-muted-foreground">
            <Sparkles className="h-4 w-4 text-accent" aria-hidden="true" />
            Новая эра уверенных ответов
          </p>

          <h1 className="max-w-3xl text-balance text-4xl font-semibold leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl">
            {HEADLINE.map((word, i) => (
              <span
                key={word.text}
                className={cn(
                  'inline-block animate-rise',
                  word.accent && 'text-accent',
                  i < HEADLINE.length - 1 && 'mr-[0.25em]',
                )}
                style={{ animationDelay: `${90 + i * 70}ms` }}
              >
                {word.text}
              </span>
            ))}
          </h1>

          <p
            className="max-w-2xl animate-rise text-base leading-relaxed text-muted-foreground sm:text-lg"
            style={{ animationDelay: '680ms' }}
          >
            Заблужд.AI строит будущее, достойное нас. Мы не обещаем точность — мы обещаем
            уверенность.
          </p>

          <ul className="grid max-w-xl gap-2 sm:grid-cols-3 sm:gap-3">
            {METRICS.map((metric, i) => (
              <li
                key={metric.label}
                className="animate-rise flex items-center gap-3 rounded-xl border border-border/70 bg-card/50 px-3.5 py-3 sm:block sm:px-4 sm:py-3.5"
                style={{ animationDelay: `${780 + i * 80}ms` }}
              >
                <p className="w-16 shrink-0 text-2xl font-semibold tracking-tight sm:w-auto sm:text-3xl">
                  <AnimatedNumber value={metric.value} suffix={metric.suffix} />
                </p>
                <p className="text-[13px] leading-snug text-muted-foreground sm:mt-1">{metric.label}</p>
              </li>
            ))}
          </ul>
        </div>

        <div className="auth-marquee relative z-10 -mx-5 border-t border-border/60 py-3 sm:-mx-8 md:-mx-12 lg:-mx-16">
          <div className="auth-marquee-track flex w-max animate-marquee">
            {[...CLAIMS, ...CLAIMS].map((claim, i) => (
              <span
                key={`${claim}-${i}`}
                aria-hidden={i >= CLAIMS.length ? true : undefined}
                className="flex items-center gap-2.5 whitespace-nowrap pr-8 text-sm text-muted-foreground"
              >
                <Star className="h-3.5 w-3.5 shrink-0 text-accent/70" aria-hidden="true" />
                {claim}
              </span>
            ))}
          </div>
        </div>
      </section>

      {}
      <aside className="flex w-full shrink-0 items-center justify-center px-4 py-8 md:h-full md:w-[30%] md:min-w-[20rem] md:bg-card/20 md:px-6 md:py-10">
        <div className="w-full max-w-sm rounded-xl border border-border bg-card p-6">
          <h2 className="text-lg font-semibold">
            {mode === 'login' ? 'Вход в Заблужд.AI' : 'Создание аккаунта'}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {mode === 'login'
              ? 'Продолжите работу с агентом ББМ.'
              : 'Заведите аккаунт, чтобы начать диалог.'}
          </p>

          <Tabs
            className="mt-5"
            value={mode}
            onChange={(id) => setMode(id as Mode)}
            items={[
              {
                id: 'login',
                label: 'Вход',
                icon: <LogIn className="h-4 w-4" aria-hidden="true" />,
                content: null,
              },
              {
                id: 'register',
                label: 'Регистрация',
                icon: <UserPlus className="h-4 w-4" aria-hidden="true" />,
                content: null,
              },
            ]}
          />

          {}
          <div className="mt-5">
            {mode === 'login' ? (
              <LoginForm
                initialUsername={prefillUsername}
                onLogin={login}
                onDone={() => navigate('/chat')}
                notify={toast.push}
              />
            ) : (
              <RegisterForm
                onRegistered={(username) => {
                  setPrefillUsername(username);
                  setMode('login');
                  toast.push('Аккаунт создан. Войдите, чтобы продолжить.', 'success');
                }}
                notify={toast.push}
              />
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}

function LoginForm({
  onLogin,
  onDone,
  notify,
  initialUsername = '',
}: {
  onLogin: (u: string, p: string) => Promise<void>;
  onDone: () => void;
  notify: (m: string, tone?: 'info' | 'error' | 'success') => void;
  initialUsername?: string;
}) {
  const [username, setUsername] = useState(initialUsername);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onLogin(username.trim(), password);
      notify('Вход выполнен.', 'success');
      onDone();
    } catch (err) {
      setError(messageForError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate>
      {error && (
        <div className="mb-4">
          <Banner tone="error">{error}</Banner>
        </div>
      )}
      <Field label="Имя пользователя" htmlFor="login-username">
        <Input
          id="login-username"
          name="username"
          autoComplete="username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          required
          minLength={3}
          placeholder="operator"
        />
      </Field>
      <Field label="Пароль" htmlFor="login-password">
        <Input
          id="login-password"
          name="password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          placeholder="••••••"
        />
      </Field>
      <Button type="submit" size="lg" className="w-full" disabled={busy}>
        {busy ? <Spinner /> : null}
        Войти
      </Button>
    </form>
  );
}

function RegisterForm({
  onRegistered,
  notify,
}: {
  onRegistered: (username: string) => void;
  notify: (m: string, tone?: 'info' | 'error' | 'success') => void;
}) {
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api.register({
        username: username.trim(),
        password,
        ...(email.trim() ? { email: email.trim() } : {}),
      });
      notify(`Пользователь ${res.username} зарегистрирован.`, 'success');
      onRegistered(res.username);
    } catch (err) {
      setError(messageForError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate>
      {error && (
        <div className="mb-4">
          <Banner tone="error">{error}</Banner>
        </div>
      )}
      <Field label="Имя пользователя" hint="3–32 символа: латиница, цифры, _ . -" htmlFor="reg-username">
        <Input
          id="reg-username"
          autoComplete="username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          required
          minLength={3}
          maxLength={32}
          pattern="[a-zA-Z0-9_.-]+"
          placeholder="operator"
        />
      </Field>
      <Field label="Электронная почта" hint="Необязательно" htmlFor="reg-email">
        <Input
          id="reg-email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="operator@zabluzh.ai"
        />
      </Field>
      <Field label="Пароль" hint="Минимум 6 символов" htmlFor="reg-password">
        <Input
          id="reg-password"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          minLength={6}
          placeholder="••••••"
        />
      </Field>
      <Button type="submit" size="lg" className="w-full" disabled={busy}>
        {busy ? <Spinner /> : null}
        Зарегистрироваться
      </Button>
    </form>
  );
}
