import { Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from '@/lib/auth';
import { ThemeProvider } from '@/lib/theme';
import { ToastProvider, Spinner } from '@/components/ui/feedback';
import { AppShell } from '@/components/layout/app-shell';
import AuthPage from '@/pages/auth';
import ChatPage from '@/pages/chat';
import NotFoundPage from '@/pages/not-found';

function FullScreenLoader() {
  return (
    <div className="flex min-h-dvh items-center justify-center gap-3 text-muted-foreground">
      <Spinner />
      <span className="text-sm">Загрузка…</span>
    </div>
  );
}

function RequireAuth() {
  const { user, loading } = useAuth();
  if (loading) return <FullScreenLoader />;
  if (!user) return <Navigate to="/login" replace />;
  return <AppShell />;
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <ToastProvider>
          <Routes>
            <Route path="/login" element={<AuthPage />} />
            <Route element={<RequireAuth />}>
              <Route index element={<Navigate to="/chat" replace />} />
              <Route path="/chat" element={<ChatPage />} />
              <Route path="/chat/:chatId" element={<ChatPage />} />
            </Route>
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </ToastProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
