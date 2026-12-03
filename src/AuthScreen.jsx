import React, { useState } from 'react'
import Button from 'react-bootstrap/Button'
import Card from 'react-bootstrap/Card'
import cadenceLogo from './assets/cadence.png'
import profileIcon from './assets/icons/user.svg'

// Shown until someone signs in. One form handles both sign in and sign up.
export default function AuthScreen({ onSignedIn }) {
  const [mode, setMode] = useState('login')
  const [error, setError] = useState('')

  async function handleSubmit(e) {
    // Prevent the browser from reloading the page
    e.preventDefault();

    // Read the form data
    const form = e.target;
    const formData = new FormData(form);

    // Or you can work with it as a plain object:
    const formJson = Object.fromEntries(formData.entries());

    const response = await fetch(`/api/${mode}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(formJson),
    });
    const data = await response.json();
    if (!response.ok) {
      setError(data.error);
      return;
    }
    onSignedIn(data);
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
              <input className="form-control mb-3" id="auth-username" name="username" required />

              <label className="form-label" htmlFor="auth-password">Password</label>
              <input className="form-control mb-3" id="auth-password" name="password" type="password" required />

              {mode === 'register' && (
                <>
                  <label className="form-label" htmlFor="auth-birth-date">Birth date</label>
                  <input className="form-control mb-3" id="auth-birth-date" name="birthDate" type="date" required />
                </>
              )}

              <div className="form-check mb-3">
                <input className="form-check-input" type="checkbox" value="" id="checkDefault"
                  onChange={(e) => setMode(e.target.checked ? 'register' : 'login')} />
                <label className="form-check-label" htmlFor="checkDefault">
                  New here? Create an account
                </label>
              </div>

              <p className="text-danger">{error}</p>
              <Button variant="dark" type="submit">{mode === 'register' ? 'Create account' : 'Sign in'}</Button>
            </form>
          </Card>
        </section>
      </main>
    </>
  )
}
