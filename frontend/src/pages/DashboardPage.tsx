import { useLanguage } from '../i18n/useLanguage'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Compass,
  Mail,
  Phone,
  Plus,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/authContextValue'
import { extractApiErrorMessage } from '../services/api'
import { authService } from '../services/authService'
import type { RolePortalResponse, User, UserRole } from '../types/auth'

const ROLE_TITLES: Record<UserRole, string> = {
  customer: 'Accommodation Seeker Workspace',
  owner: 'Property Owner Workspace',
  admin: 'Platform Administrator Console',
}

export function DashboardPage() {
  const { t } = useLanguage()
  const { user } = useAuth()
  const [portalStatus, setPortalStatus] = useState<RolePortalResponse | null>(null)
  const [portalError, setPortalError] = useState<string | null>(null)

  const [adminUsers, setAdminUsers] = useState<User[]>([])
  const [adminError, setAdminError] = useState<string | null>(null)
  const [createSuccess, setCreateSuccess] = useState<string | null>(null)
  const [newFullName, setNewFullName] = useState('')
  const [newEmail, setNewEmail] = useState('')
  const [newPhone, setNewPhone] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [newRole, setNewRole] = useState<UserRole>('admin')
  const [isCreatingUser, setIsCreatingUser] = useState(false)

  useEffect(() => {
    if (!user) return

    let active = true
    authService
      .verifyRolePortal(user.role)
      .then((res) => {
        if (active) {
          setPortalError(null)
          setPortalStatus(res)
        }
      })
      .catch((err) => {
        if (active) {
          setPortalError(extractApiErrorMessage(err, t('Failed to verify role access.')))
        }
      })

    if (user.role === 'admin') {
      authService
        .listUsers()
        .then((users) => {
          if (active) {
            setAdminError(null)
            setAdminUsers(users)
          }
        })
        .catch((err) => {
          if (active) {
            setAdminError(extractApiErrorMessage(err, t('Unable to load users list.')))
          }
        })
    }

    return () => {
      active = false
    }
  }, [user, t])

  if (!user) {
    return null
  }

  const handleAdminCreateUser = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setAdminError(null)
    setCreateSuccess(null)
    setIsCreatingUser(true)

    try {
      const created = await authService.createUserAsAdmin({
        full_name: newFullName.trim(),
        email: newEmail.trim().toLowerCase(),
        phone: newPhone.trim() || null,
        password: newPassword,
        role: newRole,
      })
      setAdminUsers((prev) => [created, ...prev])
      setCreateSuccess(`Created ${created.role} account for ${created.email}.`)
      setNewFullName('')
      setNewEmail('')
      setNewPhone('')
      setNewPassword('')
    } catch (err) {
      setAdminError(extractApiErrorMessage(err, t('Failed to create user account.')))
    } finally {
      setIsCreatingUser(false)
    }
  }

  return (
    <main className="dashboard-page">
      <div className="container dashboard-stack">
        <section className="dashboard-banner">
          <div>
            <span className="eyebrow">{t("Authenticated Session")}</span>
            <h1>{t(ROLE_TITLES[user.role])}</h1>
            <p>{t("Signed in as")}<strong>{user.full_name}</strong> ({user.email})
            </p>
          </div>
          <span className={`role-pill role-pill--${user.role}`}>
            <ShieldCheck size={15} />
            {t(user.role)}
          </span>
        </section>

        <div className="dashboard-grid">
          <section className="panel-card">
            <h2>{t("Account Profile")}</h2>
            <dl className="profile-list">
              <div>
                <dt>{t("Full name")}</dt>
                <dd>{user.full_name}</dd>
              </div>
              <div>
                <dt>{t("Email")}</dt>
                <dd className="inline-meta">
                  <Mail size={15} /> {user.email}
                </dd>
              </div>
              <div>
                <dt>{t("Phone")}</dt>
                <dd className="inline-meta">
                  <Phone size={15} /> {user.phone || t('Not provided')}
                </dd>
              </div>
              <div>
                <dt>{t("Account status")}</dt>
                <dd>{user.is_active ? t('Active') : t('Inactive')}</dd>
              </div>
            </dl>
          </section>

          <section className="panel-card">
            <h2>{t("Backend JWT & RBAC Status")}</h2>
            {portalStatus && (
              <div className="alert alert-success">
                <CheckCircle2 size={18} />
                <span>{portalStatus.message}</span>
              </div>
            )}
            {portalError && (
              <div className="alert alert-error" role="alert">
                <AlertCircle size={18} />
                <span>{portalError}</span>
              </div>
            )}
            <p className="panel-hint">
              Your session is authenticated with a Bearer JWT token verified against{' '}
              <code>{t("/api/v1/auth/me")}</code> and your role-specific endpoint.
            </p>

            <div className="dashboard-quick-links">
              <Link to="/properties" className="btn btn-secondary btn-sm">
                <Compass size={16} />{t("Browse Properties")}</Link>
              {user.role === 'owner' && (
                <>
                  <Link to="/my-properties" className="btn btn-primary btn-sm">
                    <Building2 size={16} />{t("Manage My Properties")}</Link>
                  <Link to="/properties/new" className="btn btn-ghost btn-sm">
                    <Plus size={16} />{t("Add Listing")}</Link>
                </>
              )}
            </div>
          </section>
        </div>

        {user.role === 'admin' && (
          <section className="panel-card">
            <div className="panel-header">
              <h2>
                <Users size={20} />{t("User Provisioning & Directory")}</h2>
              <span className="count-badge">{adminUsers.length} users</span>
            </div>

            {adminError && (
              <div className="alert alert-error" role="alert">
                <AlertCircle size={18} />
                <span>{adminError}</span>
              </div>
            )}
            {createSuccess && (
              <div className="alert alert-success" role="status">
                <CheckCircle2 size={18} />
                <span>{createSuccess}</span>
              </div>
            )}

            <form className="admin-create-form" onSubmit={handleAdminCreateUser}>
              <input
                type="text"
                placeholder={t("Full name")}
                value={newFullName}
                onChange={(e) => setNewFullName(e.target.value)}
                required
              />
              <input
                type="email"
                placeholder={t("Email address")}
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                required
              />
              <input
                type="tel"
                placeholder={t("Phone (optional)")}
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
              />
              <input
                type="password"
                placeholder={t("Strong password")}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
              />
              <select
                aria-label={t("User role")}
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as UserRole)}
              >
                <option value="admin">{t("Admin")}</option>
                <option value="owner">{t("Property Owner")}</option>
                <option value="customer">{t("Customer")}</option>
              </select>
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={isCreatingUser}
              >
                <UserPlus size={16} />
                {t(isCreatingUser ? 'Creating...' : 'Create user')}
              </button>
            </form>

            <div className="users-table-wrap">
              <table className="users-table">
                <thead>
                  <tr>
                    <th>{t("Name")}</th>
                    <th>{t("Email")}</th>
                    <th>{t("Role")}</th>
                    <th>{t("Status")}</th>
                  </tr>
                </thead>
                <tbody>
                  {adminUsers.map((entry) => (
                    <tr key={entry.id}>
                      <td>{entry.full_name}</td>
                      <td>{entry.email}</td>
                      <td>
                        <span className={`role-pill role-pill--${entry.role}`}>
                          {t(entry.role)}
                        </span>
                      </td>
                      <td>{entry.is_active ? t('Active') : t('Inactive')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </main>
  )
}
