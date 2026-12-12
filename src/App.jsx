import React, { useEffect, useState } from 'react'
import { apiRequest } from './api.js'
import AuthScreen from './AuthScreen.jsx'
import PostFormModal from './components/PostFormModal.jsx'
import Home from './tabs/Home.jsx'
import Workout from './tabs/Workout.jsx'
import CalendarPage from './tabs/Calendar.jsx'
import Profile from './tabs/Profile.jsx'
import cadenceLogo from './assets/cadence.png'
import homeIcon from './assets/icons/house.svg'
import workoutIcon from './assets/icons/dumbbell.svg'
import calendarIcon from './assets/icons/calendar.svg'
import profileIcon from './assets/icons/user.svg'
import settingsIcon from './assets/icons/settings.svg'

// App owns the header, footer and post form shared by every tab.
export default function App() {
  const [tab, setTab] = useState('Home')
  const [feedVersion, setFeedVersion] = useState(0)
  const [showPost, setShowPost] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [user, setUser] = useState(null)
  const [checkingSession, setCheckingSession] = useState(true)
  const [startupError, setStartupError] = useState('')

  useEffect(() => {
    let ignore = false
    setUser(null)
    apiRequest('/api/me').then((res) => {
      if (ignore) return
      if (res.ok) {
        setUser(res.data)
        setStartupError('')
      } else if (res.status !== 401) {
        setStartupError(res.error)
      }
      setCheckingSession(false)
    })
    return () => {
      ignore = true
    }
  }, [])

  function handleSignedIn(nextUser) {
    setStartupError('')
    setTab('Home')
    setUser(nextUser)
  }

  async function logOut() {
    await apiRequest('/api/logout', { method: 'POST' })
    setShowPost(false)
    setShowSettings(false)
    setTab('Home')
    setUser(null)
  }

  // 2.3 Publish a post from any tab and jump to Home so the new post is visible at the top.
  async function publishPost(body) {
    const res = await apiRequest('/api/posts', { method: 'POST', body: { body } })
    if (!res.ok) {
      return { error: res.error }
    }
    setFeedVersion((n) => n + 1)
    setTab('Home')
    window.scrollTo(0, 0)
    return { ok: true }
  }

  if (checkingSession) return null
  if (!user) return <AuthScreen onSignedIn={handleSignedIn} initialError={startupError} />

  return (
    <>
      <header className="site-header">
        <div className="d-flex justify-content-between align-items-center">
          <img src={cadenceLogo} alt="Cadence" width="122" height="48" />
          {/* Only show Settings in the header on Profile so other tabs stay uncluttered. */}
          {tab === 'Profile' && (
            <button
              type="button"
              className="btn btn-link text-dark p-2"
              onClick={() => setShowSettings(true)}
              aria-label="Settings"
              title="Settings"
            >
              <img src={settingsIcon} alt="" width="22" height="22" />
            </button>
          )}
        </div>
      </header>

      <main>
        {tab === 'Home' && (
          <Home user={user} refreshKey={feedVersion} onOpenCalendar={() => setTab('Calendar')} />
        )}
        {tab === 'Workout' && <Workout />}
        {tab === 'Calendar' && <CalendarPage />}
        {tab === 'Profile' && (
          <Profile
            showSettings={showSettings}
            onCloseSettings={() => setShowSettings(false)}
            onLogOut={logOut}
            onUserUpdated={(username) => setUser((u) => (u ? { ...u, username } : u))}
          />
        )}
      </main>

      <nav aria-label="Main navigation">
        <button aria-current={tab === 'Home' ? 'page' : undefined} onClick={() => setTab('Home')}>
          <img src={homeIcon} alt="" width="20" height="20" />
          Home
        </button>
        <button aria-current={tab === 'Workout' ? 'page' : undefined} onClick={() => setTab('Workout')}>
          <img src={workoutIcon} alt="" width="20" height="20" />
          Workout
        </button>
        <button className="post-button" onClick={() => setShowPost(true)}>
          <span aria-hidden="true">+</span>
          Post
        </button>
        <button aria-current={tab === 'Calendar' ? 'page' : undefined} onClick={() => setTab('Calendar')}>
          <img src={calendarIcon} alt="" width="20" height="20" />
          Calendar
        </button>
        <button aria-current={tab === 'Profile' ? 'page' : undefined} onClick={() => setTab('Profile')}>
          <img src={profileIcon} alt="" width="20" height="20" />
          Profile
        </button>
      </nav>

      <PostFormModal
        show={showPost}
        title="New post"
        submitLabel="Publish"
        onClose={() => setShowPost(false)}
        onSave={publishPost}
      />
    </>
  )
}
