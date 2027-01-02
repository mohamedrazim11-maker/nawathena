import { useLanguage } from '../i18n/useLanguage'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { AlertCircle, ArrowLeft, CheckCircle2, Pencil, Trash2, UserPlus, Users } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/authContextValue'
import { extractApiErrorMessage } from '../services/api'
import { authService } from '../services/authService'
import { engagementService } from '../services/engagementService'
import type { AdminUserUpdatePayload } from '../types/engagement'
import type { User, UserRole } from '../types/auth'

export function AdminUsersPage() {
  const { t } = useLanguage()
  const { user: currentAdmin } = useAuth()
  const [users, setUsers] = useState<User[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState<UserRole>('owner')
  const [isCreating, setIsCreating] = useState(false)
  const [editingUser, setEditingUser] = useState<User | null>(null)
  const [profileDraft, setProfileDraft] = useState<AdminUserUpdatePayload>({})
  const [isSavingProfile, setIsSavingProfile] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    authService
      .listUsers()
      .then((data) => {
        if (active) setUsers(data)
      })
      .catch((err) => {
        if (active) setError(extractApiErrorMessage(err, t('Unable to load users.')))
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })
    return () => {
      active = false
    }
  }, [t])

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)
    setSuccess(null)
    setIsCreating(true)
    try {
      const created = await authService.createUserAsAdmin({
        full_name: fullName.trim(),
        email: email.trim().toLowerCase(),
        phone: phone.trim() || null,
        password,
        role,
      })
      setUsers((prev) => [...prev, created])
      setSuccess(`Created ${created.role} account for ${created.email}.`)
      setFullName('')
      setEmail('')
      setPhone('')
      setPassword('')
    } catch (err) {
      setError(extractApiErrorMessage(err, t('Failed to create user.')))
    } finally {
      setIsCreating(false)
    }
  }

  const handleToggleActive = async (target: User) => {
    setError(null)
    try {
      const updated = await engagementService.adminUpdateUser(target.id, {
        is_active: !target.is_active,
      })
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)))
    } catch (err) {
      setError(extractApiErrorMessage(err, t('Failed to update user status.')))
    }
  }

  const handleToggleVerified = async (target: User) => {
    setError(null)
    try {
      const updated = await engagementService.adminUpdateUser(target.id, {
        is_verified: !target.is_verified,
      })
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)))
    } catch (err) {
      setError(extractApiErrorMessage(err, t('Failed to update verification status.')))
    }
  }

  const handleDeleteUser = async (target: User) => {
    const confirmed = window.confirm(
      `Permanently delete ${target.full_name} (${target.email}) from the system and database? This action cannot be undone.`,
    )
    if (!confirmed) return

    setError(null)
    setSuccess(null)
    setDeletingId(target.id)
    try {
      await engagementService.adminDeleteUser(target.id)
      setUsers((prev) => prev.filter((u) => u.id !== target.id))
      if (editingUser?.id === target.id) {
        setEditingUser(null)
      }
      setSuccess(`Deleted ${target.email} from the system and database.`)
    } catch (err) {
      setError(extractApiErrorMessage(err, t('Failed to delete user.')))
    } finally {
      setDeletingId(null)
    }
  }

  const beginProfileEdit = (target: User) => {
    setEditingUser(target)
    setProfileDraft({
      full_name: target.full_name,
      email: target.email,
      phone: target.phone,
      secondary_phone: target.secondary_phone,
      whatsapp_phone: target.whatsapp_phone,
      role: target.role,
    })
    setError(null)
    setSuccess(null)
  }

  const handleProfileSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!editingUser) return
    setError(null)
    setSuccess(null)
    setIsSavingProfile(true)
    try {
      const updated = await engagementService.adminUpdateUser(editingUser.id, {
        ...profileDraft,
        full_name: profileDraft.full_name?.trim(),
        email: profileDraft.email?.trim().toLowerCase(),
      })
      setUsers((prev) => prev.map((user) => (user.id === updated.id ? updated : user)))
      setSuccess(`Updated profile for ${updated.email}.`)
      setEditingUser(null)
    } catch (err) {
      setError(extractApiErrorMessage(err, t('Failed to update user profile.')))
    } finally {
      setIsSavingProfile(false)
    }
  }

  return (
    <main className="catalog-page">
      <div className="container catalog-stack">
        <Link to="/adminNawathen" className="back-link">
          <ArrowLeft size={16} />{t("Back to Admin Dashboard")}</Link>

        <section className="catalog-header">
          <div>
            <span className="eyebrow">{t("Administrator Console")}</span>
            <h1>{t("User Management")}</h1>
            <p>{t("Provision accounts, verify property owners, and manage account status.")}</p>
          </div>
          <span className="count-badge">{users.length} users</span>
        </section>

        {error && (
          <div className="alert alert-error" role="alert">
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
        )}
        {success && (
          <div className="alert alert-success" role="status">
            <CheckCircle2 size={18} />
            <span>{success}</span>
          </div>
        )}

        <section className="panel-card space-y-3">
          <h2><UserPlus size={18} />{' ' }{t("Provision New User")}</h2>
          <form className="admin-create-form" onSubmit={handleCreate}>
            <input
              type="text"
              placeholder={t("Full name")}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
            />
            <input
              type="email"
              placeholder={t("Email address")}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <input
              type="tel"
              placeholder={t("Phone (optional)")}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
            <input
              type="password"
              placeholder={t("Strong password")}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <select
              aria-label={t("User role")}
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
            >
              <option value="owner">{t("Property Owner")}</option>
              <option value="customer">{t("Customer")}</option>
              <option value="admin">{t("Admin")}</option>
            </select>
            <button type="submit" className="btn btn-primary btn-sm" disabled={isCreating}>
              {t(isCreating ? 'Creating...' : 'Create user')}
            </button>
          </form>
        </section>

        {editingUser && (
          <section className="panel-card space-y-3">
            <div className="panel-header">
              <h2><Pencil size={18} />{t('Edit')} {t(editingUser.role)} {t('profile')}</h2>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setEditingUser(null)}
              >
                Cancel
              </button>
            </div>
            <form className="admin-create-form" onSubmit={handleProfileSave}>
              <input
                aria-label={t("Full name")}
                placeholder={t("Full name")}
                value={profileDraft.full_name ?? ''}
                onChange={(event) => setProfileDraft((prev) => ({ ...prev, full_name: event.target.value }))}
                required
              />
              <input
                aria-label={t("Email address")}
                type="email"
                placeholder={t("Email address")}
                value={profileDraft.email ?? ''}
                onChange={(event) => setProfileDraft((prev) => ({ ...prev, email: event.target.value }))}
                required
              />
              <input
                aria-label={t("Mobile number")}
                type="tel"
                placeholder={t("Mobile number")}
                value={profileDraft.phone ?? ''}
                onChange={(event) => setProfileDraft((prev) => ({ ...prev, phone: event.target.value || null }))}
                required={profileDraft.role === 'owner'}
              />
              <input
                aria-label={t("Secondary phone number")}
                type="tel"
                placeholder={t("Secondary phone (optional)")}
                value={profileDraft.secondary_phone ?? ''}
                onChange={(event) => setProfileDraft((prev) => ({ ...prev, secondary_phone: event.target.value || null }))}
              />
              <input
                aria-label={t("WhatsApp number")}
                type="tel"
                placeholder={t("WhatsApp (optional)")}
                value={profileDraft.whatsapp_phone ?? ''}
                onChange={(event) => setProfileDraft((prev) => ({ ...prev, whatsapp_phone: event.target.value || null }))}
              />
              <select
                aria-label={t("Profile role")}
                value={profileDraft.role ?? editingUser.role}
                onChange={(event) => setProfileDraft((prev) => ({ ...prev, role: event.target.value as UserRole }))}
              >
                <option value="owner">{t("Property Owner")}</option>
                <option value="customer">{t("Customer")}</option>
                <option value="admin">{t("Admin")}</option>
              </select>
              <button type="submit" className="btn btn-primary btn-sm" disabled={isSavingProfile}>
                {t(isSavingProfile ? 'Saving...' : 'Save profile')}
              </button>
            </form>
          </section>
        )}

        <section className="panel-card">
          <div className="panel-header">
            <h2><Users size={18} />{' ' }{t("Registered Users")}</h2>
          </div>

          {isLoading ? (
            <div className="page-loading" role="status">
              <div className="spinner" aria-hidden="true" />
              <p>{t("Loading users...")}</p>
            </div>
          ) : (
            <div className="users-table-wrap">
              <table className="users-table">
                <thead>
                  <tr>
                    <th>{t("Name")}</th>
                    <th>{t("Email")}</th>
                    <th>{t("Role")}</th>
                    <th>{t("Verified")}</th>
                    <th>{t("Status")}</th>
                    <th>{t("Phone")}</th>
                    <th>{t("Actions")}</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((entry) => (
                    <tr key={entry.id}>
                      <td className="font-semibold">{entry.full_name}</td>
                      <td>{entry.email}</td>
                      <td>
                        <span className={`role-pill role-pill--${entry.role}`}>{t(entry.role)}</span>
                      </td>
                      <td>{entry.is_verified ? t('Verified') : t('Unverified')}</td>
                      <td>{entry.is_active ? t('Active') : t('Deactivated')}</td>
                      <td>{entry.phone || '—'}</td>
                      <td>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => beginProfileEdit(entry)}
                          >
                            <Pencil size={14} />{t("Edit profile")}</button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => handleToggleVerified(entry)}
                          >
                            {entry.is_verified ? t('Unverify') : t('Verify')}
                          </button>
                          {entry.id !== currentAdmin?.id && (
                            <>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => handleToggleActive(entry)}
                                disabled={deletingId === entry.id}
                              >
                                {entry.is_active ? t('Deactivate') : t('Activate')}
                              </button>
                              <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                onClick={() => void handleDeleteUser(entry)}
                                disabled={deletingId === entry.id}
                              >
                                <Trash2 size={14} />
                                {t(deletingId === entry.id ? 'Deleting...' : 'Delete')}
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </main>
  )
}
