import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AdminLayout } from './components/layout/AdminLayout';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { DashboardPage } from './pages/DashboardPage';
import { LoginPage } from './pages/LoginPage';
import { MessagingGovernancePage } from './pages/MessagingGovernancePage';
import { ProjectsManagementPage } from './pages/ProjectsManagementPage';
import { RewardsManagementPage } from './pages/RewardsManagementPage';
import { RolesPage } from './pages/RolesPage';
import { SettingsPage } from './pages/SettingsPage';
import { SponsorshipsManagementPage } from './pages/SponsorshipsManagementPage';
import { SubscriptionsManagementPage } from './pages/SubscriptionsManagementPage';
import { TranslationsManagementPage } from './pages/TranslationsManagementPage';
import { UsersPage } from './pages/UsersPage';
import { VideosModerationPage } from './pages/VideosModerationPage';

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F8FC] dark:bg-[#0B1220]">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-[#356DF3] border-t-transparent" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
};

export const App: React.FC = () => {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <AdminLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<DashboardPage />} />
              <Route path="users" element={<UsersPage />} />
              <Route path="roles" element={<RolesPage />} />
              <Route path="videos" element={<VideosModerationPage />} />
              <Route path="translations" element={<TranslationsManagementPage />} />
              <Route path="projects" element={<ProjectsManagementPage />} />
              <Route path="sponsorships" element={<SponsorshipsManagementPage />} />
              <Route path="messages" element={<MessagingGovernancePage />} />
              <Route path="subscriptions" element={<SubscriptionsManagementPage />} />
              <Route path="rewards" element={<RewardsManagementPage />} />
              <Route path="settings" element={<SettingsPage />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
};

export default App;
