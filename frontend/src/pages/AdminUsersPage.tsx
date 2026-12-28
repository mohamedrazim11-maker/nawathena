import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { AlertCircle, ArrowLeft, CheckCircle2, UserPlus, Users } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/authContextValue'
import { extractApiErrorMessage } from '../services/api'
import { authService } from '../services/authService'
import { engagementService } from '../services/engagementService'
import type { User, UserRole } from '../types/auth'

export function AdminUsersPage() {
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

  useEffect(() => {
    let active = true
    authService
      .listUsers()
      .then((data) => {
        if (active) setUsers(data)
      })
      .catch((err) => {
        if (active) setError(extractApiErrorMessage(err, 'Unable to load users.'))
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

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
      setUsers((prev) => [created, ...prev])
      setSuccess(`Created ${created.role} account for ${created.email}.`)
      setFullName('')
      setEmail('')
      setPhone('')
      setPassword('')
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to create user.'))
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
      setError(extractApiErrorMessage(err, 'Failed to update user status.'))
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
      setError(extractApiErrorMessage(err, 'Failed to update verification status.'))
    }
  }

  return (
    <main className="catalog-page">
      <div className="container catalog-stack">
        <Link to="/admin/dashboard" className="back-link">
          <ArrowLeft size={16} /> Back to Admin Dashboard
        </Link>

        <section className="catalog-header">
          <div>
            <span className="eyebrow">Administrator Console</span>
            <h1>User Management</h1>
            <p>Provision accounts, verify property owners, and manage account status.</p>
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
          <h2><UserPlus size={18} /> Provision New User</h2>
          <form className="admin-create-form" onSubmit={handleCreate}>
            <input
              type="text"
              placeholder="Full name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
            />
            <input
              type="email"
              placeholder="Email address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <input
              type="tel"
              placeholder="Phone (optional)"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
            <input
              type="password"
              placeholder="Strong password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <select
              aria-label="User role"
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
            >
              <option value="owner">Property Owner</option>
              <option value="customer">Customer</option>
              <option value="admin">Admin</option>
            </select>
            <button type="submit" className="btn btn-primary btn-sm" disabled={isCreating}>
              {isCreating ? 'Creating...' : 'Create user'}
            </button>
          </form>
        </section>

        <section className="panel-card">
          <div className="panel-header">
            <h2><Users size={18} /> Registered Users</h2>
          </div>

          {isLoading ? (
            <div className="page-loading" role="status">
              <div className="spinner" aria-hidden="true" />
              <p>Loading users...</p>
            </div>
          ) : (
            <div className="users-table-wrap">
              <table className="users-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Role</th>
                    <th>Verified</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((entry) => (
                    <tr key={entry.id}>
                      <td className="font-semibold">{entry.full_name}</td>
                      <td>{entry.email}</td>
                      <td>
                        <span className={`role-pill role-pill--${entry.role}`}>{entry.role}</span>
                      </td>
                      <td>{entry.is_verified ? 'Verified' : 'Unverified'}</td>
                      <td>{entry.is_active ? 'Active' : 'Deactivated'}</td>
                      <td>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => handleToggleVerified(entry)}
                          >
                            {entry.is_verified ? 'Unverify' : 'Verify'}
                          </button>
                          {entry.id !== currentAdmin?.id && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => handleToggleActive(entry)}
                            >
                              {entry.is_active ? 'Deactivate' : 'Activate'}
                            </button>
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
