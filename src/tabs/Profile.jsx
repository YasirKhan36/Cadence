import React, { useEffect, useState } from 'react'
import Alert from 'react-bootstrap/Alert'
import Button from 'react-bootstrap/Button'
import Card from 'react-bootstrap/Card'
import Col from 'react-bootstrap/Col'
import ListGroup from 'react-bootstrap/ListGroup'
import OverlayTrigger from 'react-bootstrap/OverlayTrigger'
import Tooltip from 'react-bootstrap/Tooltip'
import Modal from 'react-bootstrap/Modal'
import Row from 'react-bootstrap/Row'
import profileIcon from '../assets/icons/user.svg'
import calendarIcon from '../assets/icons/calendar.svg'
import workoutIcon from '../assets/icons/dumbbell.svg'

// Dates come from MySQL as 'YYYY-MM-DD'. Adding T00:00 reads them as local dates,
// so they don't shift to the day before in time zones behind UTC.
function formatDate(date) {
  return new Date(date + 'T00:00').toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })
}

// CreatedAt comes from MySQL as 'YYYY-MM-DD HH:MM:SS'. The T makes it a date-time JavaScript can read.
function formatDateTime(dateTime) {
  return new Date(dateTime.replace(' ', 'T')).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

// Session status for the dot: done, still ahead, or in the past and not done.
function sessionStatus(session) {
  const today = new Date().toLocaleDateString('en-CA') // en-CA formats as YYYY-MM-DD
  if (session.Is_Completed) return { label: 'Completed', bg: 'success' }
  if (session.Date >= today) return { label: 'Upcoming', bg: 'primary' }
  return { label: 'Missed', bg: 'secondary' }
}

// 1.3 View and edit profile. The server knows who is signed in from the session cookie.
export default function Profile() {
  const [profile, setProfile] = useState(null);
  const [activity, setActivity] = useState(null);
  const [posts, setPosts] = useState(null);
  const [editingPost, setEditingPost] = useState(null)
  const [showEdit, setShowEdit] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let ignore = false;
    setProfile(null);
    fetch('/api/profile').then(response => response.ok ? response.json() : null).then(result => {
      if (!ignore) {
        setProfile(result);
      }
    });
    return () => {
      ignore = true;
    };
  }, []);

  useEffect(() => {
    let ignore = false;
    setActivity(null);
    fetch('/api/profile/activity').then(response => response.ok ? response.json() : null).then(result => {
      if (!ignore) {
        setActivity(result);
      }
    });
    return () => {
      ignore = true;
    };
  }, []);

  useEffect(() => {
    let ignore = false;
    setPosts(null);
    fetch('/api/posts/mine').then(response => response.ok ? response.json() : null).then(result => {
      if (!ignore) {
        setPosts(result);
      }
    });
    return () => {
      ignore = true;
    };
  }, []);

  async function handleSubmit(e) {
    // Prevent the browser from reloading the page
    e.preventDefault();

    // Read the form data
    const form = e.target;
    const formData = new FormData(form);

    // Or you can work with it as a plain object:
    const formJson = Object.fromEntries(formData.entries());

    const response = await fetch('/api/profile', {
      method: "PUT",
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
    setProfile(data);
    setShowEdit(false)
    setNotice('Profile updated.')
  }

  async function handlePasswordSubmit(e) {
    // Prevent the browser from reloading the page
    e.preventDefault();

    // Read the form data
    const form = e.target;
    const formData = new FormData(form);

    // Or you can work with it as a plain object:
    const formJson = Object.fromEntries(formData.entries());

    const response = await fetch('/api/password', {
      method: "PUT",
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
    setShowPassword(false)
    setNotice('Password changed.')
  }

  // 2.6 Edit own post
  async function handlePostSubmit(e) {
    // Prevent the browser from reloading the page
    e.preventDefault();

    // Read the form data
    const form = e.target;
    const formData = new FormData(form);

    // Or you can work with it as a plain object:
    const formJson = Object.fromEntries(formData.entries());

    const response = await fetch(`/api/posts/${editingPost.PostNumber}`, {
      method: "PUT",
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
    setPosts(posts.map((post) => post.PostNumber === editingPost.PostNumber ? { ...post, Body: formJson.body.trim() } : post))
    setEditingPost(null)
    setNotice('Post updated.')
  }

  // 2.6 Remove own post. The server hides it; the row stays for admin records.
  async function removePost(post) {
    if (!window.confirm('Remove this post? It will disappear from the feed.')) return

    const response = await fetch(`/api/posts/${post.PostNumber}`, { method: "DELETE" });
    if (!response.ok) return
    setPosts(posts.filter((p) => p.PostNumber !== post.PostNumber))
    setProfile({ ...profile, Posts: profile.Posts - 1 })
    setNotice('Post removed.')
  }

  function openPostEdit(post) {
    setError('')
    setEditingPost(post)
  }

  function openEdit() {
    setError('')
    setShowEdit(true)
  }

  function openPassword() {
    setError('')
    setShowPassword(true)
  }

  if (!profile) return null

  const stats = [
    { title: 'Completed sessions', value: profile.CompletedSessions, icon: calendarIcon },
    { title: 'Upcoming sessions', value: profile.UpcomingSessions, icon: calendarIcon },
    { title: 'Active templates', value: profile.ActiveTemplates, icon: workoutIcon },
    { title: 'Training periods', value: profile.TrainingPeriods, icon: calendarIcon },
    { title: 'Posts', value: profile.Posts, icon: profileIcon },
  ]

  return (
    <>
      {notice && (
        <Alert variant="success" onClose={() => setNotice('')} dismissible>
          {notice}
        </Alert>
      )}

      <section aria-labelledby="profile-heading">
        <h1 id="profile-heading">
          <img src={profileIcon} alt="" width="20" height="20" /> Profile
        </h1>
        <Card as="article" body>
          <div className="d-flex align-items-center gap-3 mb-3">
            <div className="rounded-circle bg-dark text-white d-flex align-items-center justify-content-center fs-4"
              style={{ width: 56, height: 56 }} aria-hidden="true">
              {profile.Username[0].toUpperCase()}
            </div>
            <div>
              <h2 className="h4 mb-1">
                @{profile.Username} {profile.isAdmin ? <span className="text-secondary fs-6 fw-normal">· Admin</span> : null}
              </h2>
              <p className="text-secondary mb-0">Born {formatDate(profile.Birth_Date)}</p>
            </div>
          </div>
          <div className="d-flex gap-2">
            <Button variant="outline-secondary" onClick={openEdit}>Edit profile</Button>
            <Button variant="outline-secondary" onClick={openPassword}>Change password</Button>
          </div>
        </Card>
      </section>

      {profile.isAdmin ? (
        <Alert variant="secondary" className="mt-3">
          <Alert.Heading>Moderator access</Alert.Heading>
          <p className="mb-0">
            You can edit or remove other users' posts and comments. Cadence records which admin moderated each item.
          </p>
        </Alert>
      ) : null}

      <section className="community" aria-labelledby="stats-heading">
        <h2 id="stats-heading">Your training</h2>
        <Row xs={2} md={3} className="g-3">
          {stats.map((stat) => (
            <Col key={stat.title}>
              <Card className="h-100">
                <Card.Body>
                  <Card.Title className="fs-3 mb-1">{stat.value}</Card.Title>
                  <Card.Text className="text-secondary">
                    <img src={stat.icon} alt="" width="16" height="16" /> {stat.title}
                  </Card.Text>
                </Card.Body>
              </Card>
            </Col>
          ))}
        </Row>
      </section>

      {activity && (
        <>
          <section className="community" aria-labelledby="period-heading">
            <h2 id="period-heading">Current training period</h2>
            {activity.periods.length === 0 && <p className="text-secondary">No training period covers today.</p>}
            <ListGroup>
              {activity.periods.map((period) => (
                <ListGroup.Item key={period.Name + period.StartDate} className="d-flex align-items-center gap-2">
                  <span className="rounded-circle" style={{ width: 12, height: 12, background: period.Calendar_Color }} aria-hidden="true" />
                  <div className="ms-2 me-auto">
                    <div className="fw-bold">{period.Name}</div>
                    {formatDate(period.StartDate)} to {formatDate(period.EndDate)}
                  </div>
                </ListGroup.Item>
              ))}
            </ListGroup>
          </section>

          <section className="community" aria-labelledby="sessions-heading">
            <h2 id="sessions-heading">Recent sessions</h2>
            {activity.sessions.length === 0 && <p className="text-secondary">No sessions scheduled yet.</p>}
            <ListGroup as="ul">
              {activity.sessions.map((session) => {
                const status = sessionStatus(session)
                return (
                  <ListGroup.Item
                    as="li"
                    className="d-flex justify-content-between align-items-start"
                    key={session.SessionNumber}
                  >
                    <div className="ms-2 me-auto">
                      <div className="fw-bold">{session.Templates ?? 'Standalone workouts'}</div>
                      {formatDate(session.Date)}
                      {session.Start_Time && ` · ${session.Start_Time.slice(0, 5)} to ${session.End_Time.slice(0, 5)}`}
                    </div>
                    <OverlayTrigger placement="top" overlay={<Tooltip id={`status-${session.SessionNumber}`}>{status.label}</Tooltip>}>
                      <span className={`rounded-circle align-self-center bg-${status.bg}`} style={{ width: 12, height: 12 }}>
                        <span className="visually-hidden">{status.label}</span>
                      </span>
                    </OverlayTrigger>
                  </ListGroup.Item>
                )
              })}
            </ListGroup>
          </section>
        </>
      )}

      {posts && (
        <section className="community" aria-labelledby="my-posts-heading">
          <h2 id="my-posts-heading">My posts</h2>
          {posts.length === 0 && <p className="text-secondary">You haven't posted yet. Use the Post button to share something.</p>}
          {posts.map((post) => (
            <Card as="article" body className="mb-2" key={post.PostNumber}>
              <p className="mb-1">
                <strong>@{profile.Username}</strong> <span className="text-secondary">· {formatDateTime(post.CreatedAt)}</span>
              </p>
              <p className="post-body">{post.Body}</p>
              <div className="d-flex justify-content-between align-items-center">
                <span className="text-secondary">{post.Comments} {post.Comments === 1 ? 'comment' : 'comments'}</span>
                <div className="d-flex gap-2">
                  <Button variant="outline-secondary" size="sm" onClick={() => openPostEdit(post)}>Edit</Button>
                  <Button variant="outline-danger" size="sm" onClick={() => removePost(post)}>Remove</Button>
                </div>
              </div>
            </Card>
          ))}
        </section>
      )}

      <Modal centered show={editingPost !== null} onHide={() => setEditingPost(null)} aria-labelledby="edit-post-title">
        <form onSubmit={handlePostSubmit}>
          <Modal.Header closeButton>
            <Modal.Title id="edit-post-title">Edit post</Modal.Title>
          </Modal.Header>
          <Modal.Body>
            <label className="form-label" htmlFor="edit-post-body">What would you like to share?</label>
            <textarea className="form-control" id="edit-post-body" name="body" rows="4" defaultValue={editingPost?.Body} required />
            <p className="text-danger">{error}</p>
          </Modal.Body>
          <Modal.Footer>
            <Button variant="outline-secondary" onClick={() => setEditingPost(null)}>Cancel</Button>
            <Button variant="dark" type="submit">Save</Button>
          </Modal.Footer>
        </form>
      </Modal>

      <Modal centered show={showEdit} onHide={() => setShowEdit(false)} aria-labelledby="edit-profile-title">
        <form onSubmit={handleSubmit}>
          <Modal.Header closeButton>
            <Modal.Title id="edit-profile-title">Edit profile</Modal.Title>
          </Modal.Header>
          <Modal.Body>
            <label className="form-label" htmlFor="profile-username">Username</label>
            <input className="form-control mb-3" id="profile-username" name="username" defaultValue={profile.Username} required />

            <label className="form-label" htmlFor="profile-birth-date">Birth date</label>
            <input className="form-control mb-3" id="profile-birth-date" name="birthDate" type="date" defaultValue={profile.Birth_Date} required />

            <p className="text-danger">{error}</p>
          </Modal.Body>
          <Modal.Footer>
            <Button variant="outline-secondary" onClick={() => setShowEdit(false)}>Cancel</Button>
            <Button variant="dark" type="submit">Save</Button>
          </Modal.Footer>
        </form>
      </Modal>

      <Modal centered show={showPassword} onHide={() => setShowPassword(false)} aria-labelledby="password-title">
        <form onSubmit={handlePasswordSubmit}>
          <Modal.Header closeButton>
            <Modal.Title id="password-title">Change password</Modal.Title>
          </Modal.Header>
          <Modal.Body>
            <label className="form-label" htmlFor="current-password">Current password</label>
            <input className="form-control mb-3" id="current-password" name="currentPassword" type="password" autoComplete="current-password" required />

            <label className="form-label" htmlFor="new-password">New password</label>
            <input className="form-control mb-3" id="new-password" name="newPassword" type="password" autoComplete="new-password" minLength="8" required />

            <p className="text-danger">{error}</p>
          </Modal.Body>
          <Modal.Footer>
            <Button variant="outline-secondary" onClick={() => setShowPassword(false)}>Cancel</Button>
            <Button variant="dark" type="submit">Change password</Button>
          </Modal.Footer>
        </form>
      </Modal>
    </>
  )
}
