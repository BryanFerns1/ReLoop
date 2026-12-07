import { Navigate, useLocation } from 'react-router-dom';
import { useSessionStore } from '@/services/session';

export function RequireAuth({ children }: { children: React.ReactNode }) {
  const tokens = useSessionStore((state) => state.tokens);
  const location = useLocation();

  if (!tokens?.accessToken) {
    return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />;
  }
  return <>{children}</>;
}
