import { lazy, Suspense, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from '@/lib/queryClient';
import { ThemeProvider } from '@/hooks/useTheme';
import { TooltipProvider } from '@/components/ui/Tooltip';
import { ToastProvider } from '@/components/ui/Toast';
import { ScrollFrameCanvas } from '@/components/shared/ScrollFrameCanvas';
import { LoadingIndicator } from '@/components/shared/LoadingIndicator';
import { Navbar } from '@/features/landing/Navbar';
import { HeroAndStory } from '@/features/landing/HeroAndStory';
import { AuthDialogs } from '@/features/landing/AuthDialogs';
import { LoginPage } from '@/features/auth/LoginPage';
import { SignUpPage } from '@/features/auth/SignUpPage';
import { ForgotPasswordPage } from '@/features/auth/ForgotPasswordPage';
import { OnboardingPage } from '@/features/auth/OnboardingPage';
import { AppShell } from '@/components/layout/AppShell';
import { RequireAuth } from '@/features/app/RequireAuth';
import { onUnauthorised } from '@/services/apiClient';
import { DashboardPage } from '@/features/app/DashboardPage';
import { MarketplacePage } from '@/features/app/MarketplacePage';
import { InventoryPage } from '@/features/app/InventoryPage';
import { MatchesPage } from '@/features/app/MatchesPage';
import { VerificationPage } from '@/features/app/VerificationPage';
import { AlternativesPage } from '@/features/app/AlternativesPage';
import { ExchangesPage } from '@/features/app/ExchangesPage';
import { LogisticsPage } from '@/features/app/LogisticsPage';
import { TraceabilityPage } from '@/features/app/TraceabilityPage';
import { ImpactPage } from '@/features/app/ImpactPage';
import { AssistantPage } from '@/features/app/AssistantPage';
import { SettingsPage } from '@/features/app/SettingsPage';
import { ProfilePage } from '@/features/app/ProfilePage';

const LandingSections = lazy(() => import('@/features/landing/LandingSections'));

function LandingPage() {
  const navigate = useNavigate();
  const [signInOpen, setSignInOpen] = useState(false);
  const [joinOpen, setJoinOpen] = useState(false);

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const elements = document.querySelectorAll<HTMLElement>('.liquid-glass');
      elements.forEach((el) => {
        const rect = el.getBoundingClientRect();
        el.style.setProperty('--glare-x', `${e.clientX - rect.left}px`);
        el.style.setProperty('--glare-y', `${e.clientY - rect.top}px`);
        el.style.setProperty('--glare-opacity', '1');
      });
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => window.removeEventListener('pointermove', onPointerMove);
  }, []);

  return (
    <div className="relative min-h-screen">
      <ScrollFrameCanvas />

      <Navbar
        onOpenSignIn={() => navigate('/login')}
        onOpenJoin={() => navigate('/sign-up')}
      />

      <main>
        <HeroAndStory onOpenJoin={() => navigate('/sign-up')} />

        <Suspense
          fallback={
            <div className="relative z-10 flex justify-center bg-[var(--background)] py-20">
              <LoadingIndicator label="Loading sections" />
            </div>
          }
        >
          <LandingSections onOpenJoin={() => navigate('/sign-up')} />
        </Suspense>
      </main>

      <AuthDialogs
        signInOpen={signInOpen}
        onSignInOpenChange={setSignInOpen}
        joinOpen={joinOpen}
        onJoinOpenChange={setJoinOpen}
      />
    </div>
  );
}

/** Redirects to sign-in when the API reports that the session cannot be recovered. */
function SessionWatcher() {
  const navigate = useNavigate();
  useEffect(
    () =>
      onUnauthorised(() => {
        queryClient.clear();
        navigate('/login', { replace: true, state: { reason: 'expired' } });
      }),
    [navigate]
  );
  return null;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <TooltipProvider>
          <ToastProvider>
            <BrowserRouter>
              <SessionWatcher />
              <Routes>
                <Route path="/" element={<LandingPage />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/sign-up" element={<SignUpPage />} />
                <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                <Route
                  path="/onboarding"
                  element={
                    <RequireAuth>
                      <OnboardingPage />
                    </RequireAuth>
                  }
                />

                <Route
                  path="/app"
                  element={
                    <RequireAuth>
                      <AppShell />
                    </RequireAuth>
                  }
                >
                  <Route index element={<Navigate to="/app/dashboard" replace />} />
                  <Route path="dashboard" element={<DashboardPage />} />
                  <Route path="marketplace" element={<MarketplacePage />} />
                  <Route path="inventory" element={<InventoryPage />} />
                  <Route path="matches" element={<MatchesPage />} />
                  <Route path="verification" element={<VerificationPage />} />
                  <Route path="alternatives" element={<AlternativesPage />} />
                  <Route path="exchanges" element={<ExchangesPage />} />
                  <Route path="logistics" element={<LogisticsPage />} />
                  <Route path="traceability" element={<TraceabilityPage />} />
                  <Route path="impact" element={<ImpactPage />} />
                  <Route path="assistant" element={<AssistantPage />} />
                  <Route path="settings" element={<SettingsPage />} />
                  <Route path="profile" element={<ProfilePage />} />
                </Route>

                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </BrowserRouter>
          </ToastProvider>
        </TooltipProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
