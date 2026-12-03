import React, { useEffect, useState } from 'react'
import Button from 'react-bootstrap/Button'
import Modal from 'react-bootstrap/Modal'
import AuthScreen from './AuthScreen.jsx'
import logOutIcon from './assets/icons/log-out.svg'
import Home from './tabs/Home.jsx'
import Workout from './tabs/Workout.jsx'
import CalendarPage from './tabs/Calendar.jsx'
import Profile from './tabs/Profile.jsx'
import cadenceLogo from './assets/cadence.png'
import homeIcon from './assets/icons/house.svg'
import workoutIcon from './assets/icons/dumbbell.svg'
import calendarIcon from './assets/icons/calendar.svg'
import profileIcon from './assets/icons/user.svg'


// These objects stand in for the API response. Home can render real posts
// the same way once the response JSON is read into this shape.
const samplePosts = [
  {
    id: 1,
    author: '@maya',
    time: '2 hours ago',
    body: 'Finished week two of my aerobic block. The steady rows are getting easier.',
    comments: [
      { id: 1, author: '@avery', body: 'Nice work!' },
      { id: 2, author: '@maya', body: 'Thanks! Keeping the pace easy helped.' },
    ],
  },
]

// App owns the header, footer and post form shared by every tab.
export default function App() {
  const [tab, setTab] = useState('Home')
  // Keep the feed here so the post form can add to it from any tab.
  const [posts, setPosts] = useState(samplePosts)
  const [showPost, setShowPost] = useState(false)
  const [user, setUser] = useState(null);
  const [checkingSession, setCheckingSession] = useState(true);

  useEffect(() => {
    let ignore = false;
    setUser(null);
    fetch('/api/me').then(response => response.ok ? response.json() : null).then(result => {
      if (!ignore) {
        setUser(result);
        setCheckingSession(false);
      }
    });
    return () => {
      ignore = true;
    };
  }, []);

  async function logOut() {
    await fetch('/api/logout', { method: "POST" });
    setUser(null);
  }

  function publishPost(event) {
    event.preventDefault()
    const form = event.currentTarget
    const body = form.elements.body.value.trim() // Reject posts that contain only spaces.

    if (!body) {
      form.elements.body.focus()
      return
    }

    // Add the post in browser memory until the Node API can save it.
    const post = { id: Date.now(), author: 'You', time: 'Just now', body, comments: [] }
    setPosts((currentPosts) => [post, ...currentPosts])
    form.reset()
    setShowPost(false)
    // Show the new post at the top of the feed even if it was written on another tab.
    setTab('Home')
    window.scrollTo(0, 0)
  }

  if (checkingSession) return null
  if (!user) return <AuthScreen onSignedIn={setUser} />

  return (
    <>
      <header className="site-header">
        <div className="d-flex justify-content-between">
          <img src={cadenceLogo} alt="Cadence" width="122" height="48" />
          <Button variant="outline-secondary" onClick={logOut}>
            <img src={logOutIcon} alt="Log out" width="20" height="20" />
          </Button>
        </div>
      </header>

      <main>
        {tab === 'Home' && <Home posts={posts} />}
        {tab === 'Workout' && <Workout />}
        {tab === 'Calendar' && <CalendarPage />}
        {tab === 'Profile' && <Profile />}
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

      <Modal centered show={showPost} onHide={() => setShowPost(false)} aria-labelledby="post-title">
        <form onSubmit={publishPost}>
          <Modal.Header closeButton>
            <Modal.Title id="post-title">New post</Modal.Title>
          </Modal.Header>
          <Modal.Body>
            <label className="form-label" htmlFor="post-body">What would you like to share?</label>
            <textarea className="form-control" id="post-body" name="body" rows="4" required />
          </Modal.Body>
          <Modal.Footer>
            <Button variant="outline-secondary" onClick={() => setShowPost(false)}>Cancel</Button>
            <Button variant="dark" type="submit">Publish</Button>
          </Modal.Footer>
        </form>
      </Modal>
    </>
  )
}
