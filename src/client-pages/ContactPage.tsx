import { useLanguage } from '../i18n/useLanguage'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { AlertCircle, CheckCircle2, Mail, MapPin, Phone, Send } from 'lucide-react'
import { apiClient, extractApiErrorMessage } from '../services/api'

export function ContactPage() {
  const { t } = useLanguage()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submitted, setSubmitted] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)
    setSubmitted(false)
    setIsSubmitting(true)
    try {
      await apiClient.post('/api/v1/contact', {
        name: name.trim(),
        email: email.trim().toLowerCase(),
        subject: subject.trim(),
        message: message.trim(),
      })
      setSubmitted(true)
      setName('')
      setEmail('')
      setSubject('')
      setMessage('')
    } catch (err) {
      setError(extractApiErrorMessage(err, t('Unable to send your message. Please try again.')))
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="catalog-page">
      <div className="container max-w-4xl space-y-6">
        <section className="space-y-2">
          <span className="eyebrow">{t('Get in Touch')}</span>
          <h1 className="text-3xl font-bold text-slate-900 m-0">{t('Contact Nawathena')}</h1>
          <p className="text-slate-600 m-0">
            {t(
              'Have questions about listing a property, subscriptions, or finding accommodation in Sri Lanka? Reach out to our team.',
            )}
          </p>
        </section>

        <div className="dashboard-grid">
          <section className="panel-card space-y-4">
            <h2>{t('Support Channels')}</h2>
            <dl className="profile-list">
              <div>
                <dt>{t('Email')}</dt>
                <dd className="inline-meta">
                  <Mail size={15} /> {t('support@nawathena.lk')}
                </dd>
              </div>
              <div>
                <dt>{t('Phone')}</dt>
                <dd className="inline-meta">
                  <Phone size={15} /> {t('+94 11 234 5678')}
                </dd>
              </div>
              <div>
                <dt>{t('Coverage')}</dt>
                <dd className="inline-meta">
                  <MapPin size={15} /> {t('All 25 Districts, Sri Lanka')}
                </dd>
              </div>
            </dl>
          </section>

          <section className="panel-card">
            <h2>{t('Send a Message')}</h2>
            {error && (
              <div className="alert alert-error" role="alert">
                <AlertCircle size={18} />
                <span>{error}</span>
              </div>
            )}
            {submitted && (
              <div className="alert alert-success" role="status">
                <CheckCircle2 size={18} />
                <span>{t('Thank you for reaching out. Our support team will respond shortly.')}</span>
              </div>
            )}
            <form className="space-y-3" onSubmit={handleSubmit}>
              <div className="field-group">
                <label htmlFor="contact-name">{t('Your name')}</label>
                <input
                  id="contact-name"
                  className="form-control"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>
              <div className="field-group">
                <label htmlFor="contact-email">{t('Email address')}</label>
                <input
                  id="contact-email"
                  className="form-control"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
              <div className="field-group">
                <label htmlFor="contact-subject">{t('Subject')}</label>
                <input
                  id="contact-subject"
                  className="form-control"
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  required
                />
              </div>
              <div className="field-group">
                <label htmlFor="contact-msg">{t('Message')}</label>
                <textarea
                  id="contact-msg"
                  className="form-control form-textarea"
                  rows={4}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  required
                />
              </div>
              <button type="submit" className="btn btn-primary btn-sm" disabled={isSubmitting}>
                <Send size={15} />
                {t(isSubmitting ? 'Sending...' : 'Send Message')}
              </button>
            </form>
          </section>
        </div>
      </div>
    </main>
  )
}
