import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AuthPage } from './pages/AuthPage';
import { BalancePage } from './pages/BalancePage';
import { BidderProjectsPage } from './pages/BidderProjectsPage';
import { CreateEditProjectPage } from './pages/CreateEditProjectPage';
import { DisputePage } from './pages/DisputePage';
import { ExpertReviewPage } from './pages/ExpertReviewPage';
import { LandingPage } from './pages/LandingPage';
import { LegalPage } from './pages/LegalPage';
import { MarketplacePage } from './pages/MarketplacePage';
import { OpenProjectsPage } from './pages/OpenProjectsPage';
import { ProcurerProjectsPage } from './pages/ProcurerProjectsPage';
import { ProfilePage } from './pages/ProfilePage';
import { ProjectDetailPage } from './pages/ProjectDetailPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { VerifyEmailPage } from './pages/VerifyEmailPage';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return <div className="p-8 text-center text-sm text-ink-muted">Loading...</div>;
  }
  if (!user) {
    return <Navigate to="/auth" replace />;
  }
  return <>{children}</>;
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<LandingPage />} />
            <Route path="/marketplace" element={<MarketplacePage />} />
            <Route path="/open-projects" element={<OpenProjectsPage />} />
            <Route path="/legal/:doc" element={<LegalPage />} />
            <Route path="/auth" element={<AuthPage />} />
            <Route path="/verify-email" element={<VerifyEmailPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/projects/:id" element={<ProjectDetailPage />} />
            <Route path="/expert/review/:token" element={<ExpertReviewPage />} />
            <Route
              path="/procurer/projects"
              element={
                <ProtectedRoute>
                  <ProcurerProjectsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/procurer/projects/new"
              element={
                <ProtectedRoute>
                  <CreateEditProjectPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/procurer/projects/:id/edit"
              element={
                <ProtectedRoute>
                  <CreateEditProjectPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/bidder/projects"
              element={
                <ProtectedRoute>
                  <BidderProjectsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/balance"
              element={
                <ProtectedRoute>
                  <BalancePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/profile"
              element={
                <ProtectedRoute>
                  <ProfilePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/disputes/:id"
              element={
                <ProtectedRoute>
                  <DisputePage />
                </ProtectedRoute>
              }
            />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
