import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { ThemeProvider } from './context/ThemeContext'
import { LanguageProvider } from './context/LanguageContext'
import { AppProvider } from './context/AppContext'
import { PublicLayout } from './layouts/PublicLayout'
import { DashboardLayout } from './layouts/DashboardLayout'
import { ProtectedRoute } from './components/ProtectedRoute'

// Public Pages
import { HomePage } from './pages/HomePage'
import { DoctorsPage } from './pages/DoctorsPage'
import { AboutPage } from './pages/AboutPage'
import { FaqPage } from './pages/FaqPage'
import { LoginPage } from './pages/LoginPage'
import { RegisterPage } from './pages/RegisterPage'
import { DoctorOnboardingPage } from './pages/DoctorOnboardingPage'
import { BkashCallbackPage } from './pages/BkashCallbackPage'

// Patient Pages
import { PatientDashboard } from './pages/patient/PatientDashboard'
import { PatientAppointments } from './pages/patient/PatientAppointments'
import { PatientFindDoctors } from './pages/patient/PatientFindDoctors'
import { DoctorProfileBookingPage } from './pages/patient/DoctorProfileBookingPage'
import { PatientAiAssistant } from './pages/patient/PatientAiAssistant'
import { PatientMedicalRecords } from './pages/patient/PatientMedicalRecords'
import { PatientNotifications } from './pages/patient/PatientNotifications'
import { PatientProfile } from './pages/patient/PatientProfile'

// Doctor Pages
import { DoctorDashboard } from './pages/doctor/DoctorDashboard'
import { DoctorSchedule } from './pages/doctor/DoctorSchedule'
import { DoctorAppointments } from './pages/doctor/DoctorAppointments'
import { DoctorPatients } from './pages/doctor/DoctorPatients'
import { DoctorConsultation } from './pages/doctor/DoctorConsultation'
import { DoctorNotifications } from './pages/doctor/DoctorNotifications'
import { DoctorProfile } from './pages/doctor/DoctorProfile'

// Admin Pages
import { AdminDashboard } from './pages/admin/AdminDashboard'
import { AdminDoctors } from './pages/admin/AdminDoctors'
import { AdminPatients } from './pages/admin/AdminPatients'
import { AdminAppointments } from './pages/admin/AdminAppointments'
import { AdminTransactions } from './pages/admin/AdminTransactions'
import { AdminReviews } from './pages/admin/AdminReviews'
import { AdminAudit } from './pages/admin/AdminAudit'
import { AdminSecurityMonitor } from './pages/admin/AdminSecurityMonitor'
import { AdminCallRecords } from './pages/admin/AdminCallRecords'
import { AdminReports } from './pages/admin/AdminReports'

import { ScrollToTop } from './components/ScrollToTop'
import { SecurityBlockGate } from './components/SecurityBlockGate'
import { AppointmentChatWidget } from './components/AppointmentChatWidget'
import { VoiceCommandWidget } from './components/VoiceCommandWidget'
import './App.css'
import './dashboard.css'

function App() {
  return (
    <ThemeProvider>
      <LanguageProvider>
        <AppProvider>
          <BrowserRouter>
            <ScrollToTop />
            <SecurityBlockGate>
              <Routes>
              {/* Public Website Routes */}
              <Route path="/" element={<PublicLayout />}>
                <Route index element={<HomePage />} />
                <Route path="doctors" element={<DoctorsPage />} />
                <Route path="doctors/:id" element={<DoctorProfileBookingPage />} />
                <Route path="about" element={<AboutPage />} />
                <Route path="faq" element={<FaqPage />} />
                <Route path="login" element={<LoginPage />} />
                <Route path="register" element={<RegisterPage />} />
              </Route>

              {/* Standalone Distraction-Free bKash Checkout Callback & Receipt */}
              <Route path="/payment/bkash/callback" element={<BkashCallbackPage />} />

              {/* Authenticated Doctor Onboarding & Mandatory Certification Upload */}
              <Route path="/doctor-onboarding" element={<DoctorOnboardingPage />} />

              {/* Patient Dashboard Routes (Authenticated Patient Only) */}
              <Route
                path="/patient"
                element={
                  <ProtectedRoute allowedRoles={['patient']}>
                    <DashboardLayout />
                  </ProtectedRoute>
                }
              >
                <Route index element={<Navigate to="/patient/dashboard" replace />} />
                <Route path="dashboard" element={<PatientDashboard />} />
                <Route path="appointments" element={<PatientAppointments />} />
                <Route path="find-doctors" element={<PatientFindDoctors />} />
                <Route path="find-doctors/:id" element={<DoctorProfileBookingPage />} />
                <Route path="ai-assistant" element={<PatientAiAssistant />} />
                <Route path="medical-records" element={<PatientMedicalRecords />} />
                <Route path="notifications" element={<PatientNotifications />} />
                <Route path="profile" element={<PatientProfile />} />
              </Route>

              {/* Doctor Dashboard Routes (Authenticated Doctor Only) */}
              <Route
                path="/doctor"
                element={
                  <ProtectedRoute allowedRoles={['doctor']}>
                    <DashboardLayout />
                  </ProtectedRoute>
                }
              >
                <Route index element={<Navigate to="/doctor/dashboard" replace />} />
                <Route path="dashboard" element={<DoctorDashboard />} />
                <Route path="schedule" element={<DoctorSchedule />} />
                <Route path="appointments" element={<DoctorAppointments />} />
                <Route path="patients" element={<DoctorPatients />} />
                <Route path="consultations" element={<DoctorConsultation />} />
                <Route path="notifications" element={<DoctorNotifications />} />
                <Route path="profile" element={<DoctorProfile />} />
              </Route>

              {/* Admin Dashboard Routes (Authenticated Admin Only) */}
              <Route
                path="/admin"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <DashboardLayout />
                  </ProtectedRoute>
                }
              >
                <Route index element={<Navigate to="/admin/dashboard" replace />} />
                <Route path="dashboard" element={<AdminDashboard />} />
                <Route path="doctors" element={<AdminDoctors />} />
                <Route path="patients" element={<AdminPatients />} />
                <Route path="appointments" element={<AdminAppointments />} />
                <Route path="transactions" element={<AdminTransactions />} />
                <Route path="reviews" element={<AdminReviews />} />
                <Route path="audit" element={<AdminAudit />} />
                <Route path="security" element={<AdminSecurityMonitor />} />
                <Route path="records" element={<AdminCallRecords />} />
                <Route path="reports" element={<AdminReports />} />
              </Route>

              {/* Fallback route */}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
            <AppointmentChatWidget />
            <VoiceCommandWidget />
            </SecurityBlockGate>
          </BrowserRouter>
        </AppProvider>
      </LanguageProvider>
    </ThemeProvider>
  )
}

export default App
