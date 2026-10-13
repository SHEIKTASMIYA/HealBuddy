import { Routes, Route, Navigate } from 'react-router-dom'
import AppLayout from './components/layout/AppLayout.jsx'
import ErrorBoundary from './components/ui/ErrorBoundary.jsx'

import LandingPage from './pages/LandingPage.jsx'
import LoginPage from './pages/LoginPage.jsx'
import SignupPage from './pages/SignupPage.jsx'
import ProfileSetupPage from './pages/ProfileSetupPage.jsx'
import DashboardPage from './pages/DashboardPage.jsx'
import ProfilePage from './pages/ProfilePage.jsx'
import ReportsPage from './pages/ReportsPage.jsx'
import SymptomsPage from './pages/SymptomsPage.jsx'
import MedicinesPage from './pages/MedicinesPage.jsx'
import HealthHistoryPage from './pages/HealthHistoryPage.jsx'
import VoiceAssistantPage from './pages/VoiceAssistantPage.jsx'
import FindCarePage from './pages/FindCarePage.jsx'
import DoctorSummaryPage from './pages/DoctorSummaryPage.jsx'

export default function App() {
  return (
    <ErrorBoundary>
      <Routes>
        {/* Public & onboarding pages */}
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/signup" element={<SignupPage />} />
        <Route path="/profile-setup" element={<ProfileSetupPage />} />

        {/* App pages: these all share the sidebar layout */}
        <Route element={<AppLayout />}>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/reports" element={<ReportsPage />} />
          <Route path="/symptoms" element={<SymptomsPage />} />
          <Route path="/medicines" element={<MedicinesPage />} />
          <Route path="/history" element={<HealthHistoryPage />} />
          <Route path="/voice" element={<VoiceAssistantPage />} />
          <Route path="/find-care" element={<FindCarePage />} />
          <Route path="/doctor-summary" element={<DoctorSummaryPage />} />
        </Route>

        {/* Unknown address: go back to the landing page */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </ErrorBoundary>
  )
}
