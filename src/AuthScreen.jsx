import React, { useEffect, useState } from 'react'
import Alert from 'react-bootstrap/Alert'
import Button from 'react-bootstrap/Button'
import Card from 'react-bootstrap/Card'
import { apiRequest } from './api.js'
import cadenceLogo from './assets/cadence.png'
import profileIcon from './assets/icons/user.svg'

// Shown until someone signs in. One form handles both sign in and sign up.
export default function AuthScreen({ onSignedIn, initialError = '' }) {
  const [mode, setMode] = useState('login')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState(initialError)
  const [submitting, setSubmitting] = useState(false)
  const today = new Date().toLocaleDateString('en-CA')

  useEffect(() => {
    if (initialError) {
      setError(initialError)
    }
  }, [initialError])

  // FormData submit handler adapted from React docs: https://react.dev/reference/react-dom/components/input#reading-the-input-values-when-submitting-a-form
  async function handleSubmit(e) {
    // Prevent the browser from reloading the page
    e.preventDefault();

    // Read the form data
    const form = e.target;
    const formData = new FormData(form);

    // Or you can work with it as a plain object:
    const formJson = Object.fromEntries(formData.entries());

    if (mode === 'register' && formJson.password !== formJson.confirmPassword) {
      setError('Passwords do not match')
      return
    }
    delete formJson.confirmPassword // Client-only check; /api/register does not use this field.

    setSubmitting(true)
    setError('')
    const res = await apiRequest(`/api/${mode}`, {
      method: 'POST',
      body: formJson,
    })
    setSubmitting(false)

    if (!res.ok) {
      setError(res.error)
      return
    }
    onSignedIn(res.data)
  }

  return (
    <>
      <header className="site-header">
        <div><img src={cadenceLogo} alt="Cadence" width="122" height="48" /></div>
      </header>

      <main>
        <section aria-labelledby="auth-heading">
          <h1 id="auth-heading">
            <img src={profileIcon} alt="" width="20" height="20" /> {mode === 'register' ? 'Create account' : 'Sign in'}
          </h1>
          <Card as="article" body>
            <form onSubmit={handleSubmit}>
              <label className="form-label" htmlFor="auth-username">Username</label>
              <input
                className="form-control mb-3"
                id="auth-username"
                name="username"
                autoComplete="username"
                disabled={submitting}
                required
              />

              <label className="form-label" htmlFor="auth-password">Password</label>
              <input
                className="form-control mb-2"
                id="auth-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                minLength={mode === 'register' ? 8 : undefined}
                disabled={submitting}
                required
              />

              {mode === 'register' && (
                <>
                  <label className="form-label" htmlFor="auth-confirm-password">Confirm password</label>
                  <input
                    className="form-control mb-2"
                    id="auth-confirm-password"
                    name="confirmPassword"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    minLength={8}
                    disabled={submitting}
                    required
                  />
                </>
              )}

              <div className="form-check mb-3">
                <input
                  className="form-check-input"
                  type="checkbox"
                  checked={showPassword}
                  id="showPasswordCheck"
                  disabled={submitting}
                  onChange={(e) => setShowPassword(e.target.checked)}
                />
                <label className="form-check-label" htmlFor="showPasswordCheck">
                  Show password
                </label>
              </div>

              {mode === 'register' && (
                <>
                  <label className="form-label" htmlFor="auth-birth-date">Birth date</label>
                  <input
                    className="form-control mb-3"
                    id="auth-birth-date"
                    name="birthDate"
                    type="date"
                    min="1900-01-01"
                    max={today}
                    disabled={submitting}
                    required
                  />
                </>
              )}

              <div className="form-check mb-3">
                <input
                  className="form-check-input"
                  type="checkbox"
                  checked={mode === 'register'}
                  id="checkDefault"
                  disabled={submitting}
                  onChange={(e) => {
                    setError('')
                    setMode(e.target.checked ? 'register' : 'login')
                  }}
                />
                <label className="form-check-label" htmlFor="checkDefault">
                  New here? Create an account
                </label>
              </div>

              {error && <Alert variant="danger" className="py-2">{error}</Alert>}
              <Button variant="dark" type="submit" disabled={submitting}>
                {submitting
                  ? (mode === 'register' ? 'Creating account...' : 'Signing in...')
                  : (mode === 'register' ? 'Create account' : 'Sign in')}
              </Button>
            </form>
          </Card>
        </section>
      </main>
    </>
  )
}
