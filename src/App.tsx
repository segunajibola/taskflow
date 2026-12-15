import { QueryClientProvider } from '@tanstack/react-query'
import { lazy, Suspense } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router'

import { AppShell } from '@/components/layout/AppShell'
import { FullScreenLoader } from '@/components/layout/FullScreenLoader'
import { PwaUpdatePrompt } from '@/components/layout/PwaUpdatePrompt'
import { RouteGuard } from '@/components/layout/RouteGuard'
import { StartRoute } from '@/components/layout/StartRoute'
import { AuthProvider } from '@/contexts/AuthProvider'
import { ThemeProvider } from '@/contexts/ThemeProvider'
import { ToastProvider } from '@/contexts/ToastProvider'
import { envError } from '@/lib/env'
import { queryClient } from '@/lib/query-client'
import HomePage from '@/pages/HomePage'
import SetupRequiredPage from '@/pages/SetupRequiredPage'

// The dashboard loads immediately; other screens are split into separate
// files so the first load on a phone stays small.
const TasksPage = lazy(() => import('@/pages/TasksPage'))
const CalendarPage = lazy(() => import('@/pages/CalendarPage'))
const ProgressPage = lazy(() => import('@/pages/ProgressPage'))
const SettingsPage = lazy(() => import('@/pages/SettingsPage'))
const LoginPage = lazy(() => import('@/pages/LoginPage'))
const RegisterPage = lazy(() => import('@/pages/RegisterPage'))
const ForgotPasswordPage = lazy(() => import('@/pages/ForgotPasswordPage'))
const ResetPasswordPage = lazy(() => import('@/pages/ResetPasswordPage'))
const LandingPage = lazy(() => import('@/pages/LandingPage'))
const PeoplePage = lazy(() => import('@/pages/PeoplePage'))
const AdminPage = lazy(() => import('@/pages/AdminPage'))
const InvitePage = lazy(() => import('@/pages/InvitePage'))
const NotFoundPage = lazy(() => import('@/pages/NotFoundPage'))

export default function App() {
  return (
    <ThemeProvider>
      {envError ? (
        <SetupRequiredPage />
      ) : (
        <QueryClientProvider client={queryClient}>
          <ToastProvider>
          <AuthProvider>
            <BrowserRouter>
              <Suspense fallback={<FullScreenLoader />}>
                <Routes>
                  {/* Landing page for first-time visitors; otherwise straight into the app */}
                  <Route index element={<StartRoute />} />

                  {/* Signed-out only */}
                  <Route element={<RouteGuard access="guest" />}>
                    <Route path="welcome" element={<LandingPage />} />
                    <Route path="login" element={<LoginPage />} />
                    <Route path="register" element={<RegisterPage />} />
                    <Route path="forgot-password" element={<ForgotPasswordPage />} />
                  </Route>

                  {/* Open while completing a reset from an email link */}
                  <Route element={<RouteGuard access="recovery" />}>
                    <Route path="reset-password" element={<ResetPasswordPage />} />
                  </Route>

                  {/* Signed-in only */}
                  <Route element={<RouteGuard access="protected" />}>
                    <Route element={<AppShell />}>
                      <Route path="dashboard" element={<HomePage />} />
                      <Route path="tasks" element={<TasksPage />} />
                      <Route path="calendar" element={<CalendarPage />} />
                      <Route path="progress" element={<ProgressPage />} />
                      <Route path="settings" element={<SettingsPage />} />
                      <Route path="people" element={<PeoplePage />} />
                      <Route path="admin" element={<AdminPage />} />
                    </Route>
                  </Route>

                  {/* Invite links: works signed in or out */}
                  <Route path="invite/:token" element={<InvitePage />} />

                  <Route path="*" element={<NotFoundPage />} />
                </Routes>
              </Suspense>
            </BrowserRouter>
          </AuthProvider>
          </ToastProvider>
        </QueryClientProvider>
      )}
      <PwaUpdatePrompt />
    </ThemeProvider>
  )
}
