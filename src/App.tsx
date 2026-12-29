import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Footer } from './components/Footer'
import { Navbar } from './components/Navbar'
import { ProtectedRoute } from './components/ProtectedRoute'
import { RouteSEO } from './components/SEO'
import { AuthProvider } from './context/AuthContext'
import { useAuth } from './context/authContextValue'
import { FavouritesProvider } from './context/FavouritesContext'
import { LanguageProvider } from './i18n/LanguageContext'
import { AboutPage } from './client-pages/AboutPage'
import { AdminDashboardPage } from './client-pages/AdminDashboardPage'
import { AdminLoginPage } from './client-pages/AdminLoginPage'
import { AdminPropertiesPage } from './client-pages/AdminPropertiesPage'
import { AdminReportsPage } from './client-pages/AdminReportsPage'
import { AdminSubscriptionsPage } from './client-pages/AdminSubscriptionsPage'
import { AdminUsersPage } from './client-pages/AdminUsersPage'
import { AuthConfirmPage } from './client-pages/AuthConfirmPage'
import { ContactPage } from './client-pages/ContactPage'
import { CustomerDashboardPage } from './client-pages/CustomerDashboardPage'
import { CustomerInquiriesPage } from './client-pages/CustomerInquiriesPage'
import { FavouritesPage } from './client-pages/FavouritesPage'
import { HomePage } from './client-pages/HomePage'
import { LoginPage } from './client-pages/LoginPage'
import { OwnerInquiriesPage } from './client-pages/OwnerInquiriesPage'
import { OwnerPropertiesPage } from './client-pages/OwnerPropertiesPage'
import { OwnerSubscriptionsPage } from './client-pages/OwnerSubscriptionsPage'
import { ProfilePage } from './client-pages/ProfilePage'
import { PropertiesPage } from './client-pages/PropertiesPage'
import { PropertyDetailPage } from './client-pages/PropertyDetailPage'
import { PropertyFormPage } from './client-pages/PropertyFormPage'
import { RegisterPage } from './client-pages/RegisterPage'

function RoleDashboardRedirect() {
  const { user, isLoading } = useAuth()
  if (isLoading) {
    return (
      <div className="page-loading" role="status">
        <div className="spinner" aria-hidden="true" />
        <p>Loading your workspace...</p>
      </div>
    )
  }
  if (!user) return <Navigate to="/login" replace />
  if (user.role === 'owner') return <Navigate to="/owner/dashboard" replace />
  if (user.role === 'admin') return <Navigate to="/adminNawathen" replace />
  return <Navigate to="/customer/dashboard" replace />
}

export function App() {
  return (
    <LanguageProvider>
      <BrowserRouter>
        <RouteSEO />
        <AuthProvider>
          <FavouritesProvider>
            <div className="app-shell">
              <Navbar />
              <Routes>
              {/* Public pages */}
              <Route path="/" element={<HomePage />} />
              <Route path="/properties" element={<PropertiesPage />} />
              <Route path="/properties/:id" element={<PropertyDetailPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/adminNawathen/login" element={<AdminLoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/auth/confirm" element={<AuthConfirmPage />} />
              <Route path="/about" element={<AboutPage />} />
              <Route path="/contact" element={<ContactPage />} />

              {/* Smart role redirect & shared profile */}
              <Route
                path="/dashboard"
                element={
                  <ProtectedRoute>
                    <RoleDashboardRedirect />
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

              {/* Customer pages */}
              <Route
                path="/customer/dashboard"
                element={
                  <ProtectedRoute allowedRoles={['customer']}>
                    <CustomerDashboardPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/customer/favourites"
                element={
                  <ProtectedRoute allowedRoles={['customer']}>
                    <FavouritesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/customer/inquiries"
                element={
                  <ProtectedRoute allowedRoles={['customer']}>
                    <CustomerInquiriesPage />
                  </ProtectedRoute>
                }
              />

              {/* Owner pages */}
              <Route
                path="/owner/dashboard"
                element={
                  <ProtectedRoute allowedRoles={['owner']}>
                    <OwnerPropertiesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/my-properties"
                element={
                  <ProtectedRoute allowedRoles={['owner']}>
                    <OwnerPropertiesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/properties/new"
                element={
                  <ProtectedRoute allowedRoles={['owner']}>
                    <PropertyFormPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/properties/:id/edit"
                element={
                  <ProtectedRoute allowedRoles={['owner']}>
                    <PropertyFormPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/owner/inquiries"
                element={
                  <ProtectedRoute allowedRoles={['owner']}>
                    <OwnerInquiriesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/owner/subscriptions"
                element={
                  <ProtectedRoute allowedRoles={['owner']}>
                    <OwnerSubscriptionsPage />
                  </ProtectedRoute>
                }
              />

              {/* Admin pages */}
              <Route
                path="/adminNawathen"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <AdminDashboardPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/dashboard"
                element={<Navigate to="/adminNawathen" replace />}
              />
              <Route
                path="/admin/users"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <AdminUsersPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/properties"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <AdminPropertiesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/reports"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <AdminReportsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/subscriptions"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <AdminSubscriptionsPage />
                  </ProtectedRoute>
                }
              />

              <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
              <Footer />
            </div>
          </FavouritesProvider>
        </AuthProvider>
      </BrowserRouter>
    </LanguageProvider>
  )
}

export default App
