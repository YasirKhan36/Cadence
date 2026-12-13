import React, { useEffect, useState } from 'react'
import Alert from 'react-bootstrap/Alert'
import Badge from 'react-bootstrap/Badge'
import Button from 'react-bootstrap/Button'
import Card from 'react-bootstrap/Card'
import Col from 'react-bootstrap/Col'
import ListGroup from 'react-bootstrap/ListGroup'
import Modal from 'react-bootstrap/Modal'
import Nav from 'react-bootstrap/Nav'
import OverlayTrigger from 'react-bootstrap/OverlayTrigger'
import ProgressBar from 'react-bootstrap/ProgressBar'
import Row from 'react-bootstrap/Row'
import Spinner from 'react-bootstrap/Spinner'
import Tooltip from 'react-bootstrap/Tooltip'
import { apiRequest } from '../api.js'
import { formatDate, formatDateTime, formatTime } from '../format.js'
import PostFormModal from '../components/PostFormModal.jsx'
import CommentThread from '../components/CommentThread.jsx'
import profileIcon from '../assets/icons/user.svg'
import logOutIcon from '../assets/icons/log-out.svg'

// Session status for the dot: done, still ahead, or in the past and not done.
function sessionStatus(session) {
  const today = new Date().toLocaleDateString('en-CA') // en-CA formats as YYYY-MM-DD
  if (session.Is_Completed) return { label: 'Completed', bg: 'success' }
  if (session.Date >= today) return { label: 'Upcoming', bg: 'primary' }
  return { label: 'Missed', bg: 'secondary' }
}

// Compute progress through an active training period using local calendar dates.
function periodProgress(startDate, endDate) {
  const dayMs = 86400000
  const start = new Date(startDate + 'T00:00') // T00:00 parses as local midnight instead of UTC.
  const end = new Date(endDate + 'T00:00')
  const today = new Date(new Date().toLocaleDateString('en-CA') + 'T00:00')
  const totalDays = Math.max(1, Math.round((end - start) / dayMs) + 1) // +1 because start and end dates are inclusive.
  const elapsedDays = Math.min(totalDays, Math.max(1, Math.round((today - start) / dayMs) + 1))
  const daysLeft = Math.max(0, Math.round((end - today) / dayMs))
  const percent = Math.round((elapsedDays / totalDays) * 100)
  const leftLabel = daysLeft === 0 ? 'Ends today' : daysLeft === 1 ? '1 day left' : `${daysLeft} days left`
  return { percent, leftLabel }
}

// 1.3 View and edit profile. The server knows who is signed in from the session cookie.
export default function Profile({ showSettings, onCloseSettings, onLogOut, onUserUpdated }) {
  const [section, setSection] = useState('activity')
  const [profile, setProfile] = useState(null)
  const [activity, setActivity] = useState(null)
  const [posts, setPosts] = useState(null)
  const [moderationLog, setModerationLog] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [openThreads, setOpenThreads] = useState({})
  const [editingPost, setEditingPost] = useState(null)
  const [showEdit, setShowEdit] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const today = new Date().toLocaleDateString('en-CA')

  // Ignore-flag fetch pattern adapted from React docs: https://react.dev/reference/react/useEffect#fetching-data-with-effects
  useEffect(() => {
    let ignore = false
    setProfile(null)
    setLoadError('')
    apiRequest('/api/profile').then((res) => {
      if (ignore) return
      if (!res.ok) {
        setLoadError(res.error)
        return
      }
      setProfile(res.data)
    })
    return () => {
      ignore = true
    }
  }, [])

  useEffect(() => {
    let ignore = false
    setActivity(null)
    apiRequest('/api/profile/activity').then((res) => {
      if (!ignore && res.ok) {
        setActivity(res.data)
      }
    })
    return () => {
      ignore = true
    }
  }, [])

  useEffect(() => {
    let ignore = false
    setPosts(null)
    apiRequest('/api/posts/mine').then((res) => {
      if (!ignore && res.ok) {
        setPosts(res.data)
      }
    })
    return () => {
      ignore = true
    }
  }, [])

  useEffect(() => {
    if (!profile?.isAdmin) return // Only admins can read /api/admin/moderation-log.
    let ignore = false
    apiRequest('/api/admin/moderation-log').then((res) => {
      if (!ignore && res.ok) {
        setModerationLog(res.data)
      }
    })
    return () => {
      ignore = true
    }
  }, [profile?.isAdmin])

  // FormData submit handlers adapted from React docs: https://react.dev/reference/react-dom/components/input#reading-the-input-values-when-submitting-a-form
  async function handleSubmit(e) {
    // Prevent the browser from reloading the page
    e.preventDefault();

    // Read the form data
    const form = e.target;
    const formData = new FormData(form);

    // Or you can work with it as a plain object:
    const formJson = Object.fromEntries(formData.entries());

    const res = await apiRequest('/api/profile', { method: 'PUT', body: formJson })
    if (!res.ok) {
      setError(res.error)
      return
    }
    setProfile(res.data)
    onUserUpdated?.(res.data.Username)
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

    const res = await apiRequest('/api/password', { method: 'PUT', body: formJson })
    if (!res.ok) {
      setError(res.error)
      return
    }
    setShowPassword(false)
    setNotice('Password changed.')
  }

  // 2.6 Edit own post
  async function savePostEdit(body) {
    const res = await apiRequest(`/api/posts/${editingPost.PostNumber}`, {
      method: 'PUT',
      body: { body },
    })
    if (!res.ok) {
      return { error: res.error }
    }
    setPosts(posts.map((post) => (post.PostNumber === editingPost.PostNumber ? { ...post, Body: body } : post)))
    setNotice('Post updated.')
    return { ok: true }
  }

  // 2.6 Remove own post. The server hides it; the row stays for admin records.
  async function removePost(post) {
    if (!window.confirm('Remove this post? It will disappear from the feed.')) return

    const res = await apiRequest(`/api/posts/${post.PostNumber}`, { method: 'DELETE' })
    if (!res.ok) {
      setLoadError(res.error)
      return
    }
    setPosts(posts.filter((p) => p.PostNumber !== post.PostNumber))
    setProfile({ ...profile, Posts: Math.max(0, profile.Posts - 1) })
    setNotice('Post removed.')
  }

  // Track expanded comment threads by PostNumber and keep each post's comment count in sync.
  function toggleThread(postNumber) {
    setOpenThreads((current) => ({ ...current, [postNumber]: !current[postNumber] }))
  }

  function adjustCommentCount(postNumber, delta) {
    setPosts((current) => current.map((post) => (
      post.PostNumber === postNumber
        ? { ...post, Comments: Math.max(0, Number(post.Comments) + delta) }
        : post
    )))
  }

  function openEdit() {
    onCloseSettings?.()
    setError('')
    setShowEdit(true)
  }

  function openPassword() {
    onCloseSettings?.()
    setError('')
    setShowPassword(true)
  }

  if (loadError && !profile) {
    return <Alert variant="danger">{loadError}</Alert>
  }

  if (!profile) {
    return (
      <div className="text-secondary">
        <Spinner animation="border" size="sm" role="status" className="me-2" />
        Loading profile...
      </div>
    )
  }

  const stats = [
    { label: 'Completed', value: profile.CompletedSessions },
    { label: 'Upcoming', value: profile.UpcomingSessions },
    { label: 'Templates', value: profile.ActiveTemplates },
    { label: 'Posts', value: profile.Posts },
  ]

  return (
    <>
      {notice && (
        <Alert variant="success" onClose={() => setNotice('')} dismissible>
          {notice}
        </Alert>
      )}
      {loadError && (
        <Alert variant="danger" onClose={() => setLoadError('')} dismissible>
          {loadError}
        </Alert>
      )}

      <section aria-labelledby="profile-heading">
        <h1 id="profile-heading">
          <img src={profileIcon} alt="" width="20" height="20" /> Profile
        </h1>
        <Card as="article" body>
          <div className="d-flex align-items-center gap-3">
            <div
              className="rounded-circle bg-dark text-white d-flex align-items-center justify-content-center fs-4 flex-shrink-0"
              style={{ width: 52, height: 52 }}
              aria-hidden="true"
            >
              {profile.Username[0].toUpperCase()}
            </div>
            <div>
              <div className="d-flex align-items-center gap-2">
                <h2 className="h5 mb-0">@{profile.Username}</h2>
                {profile.isAdmin ? <Badge bg="dark">Admin</Badge> : null}
              </div>
              <p className="text-secondary small mb-0">Born {formatDate(profile.Birth_Date)}</p>
            </div>
          </div>

          <Row xs={4} className="text-center border-top pt-3 mt-3 g-2">
            {stats.map((stat) => (
              <Col key={stat.label}>
                <div className="fs-5 fw-semibold lh-sm">{stat.value}</div>
                <div className="text-secondary small">{stat.label}</div>
              </Col>
            ))}
          </Row>
        </Card>
      </section>

      {/* Underline tabs adapted from React-Bootstrap Navs docs: https://react-bootstrap.netlify.app/docs/components/navs/ */}
      <Nav variant="underline" activeKey={section} onSelect={(key) => setSection(key)} className="mt-3 mb-3">
        <Nav.Item>
          <Nav.Link eventKey="activity" className="text-dark">Activity</Nav.Link>
        </Nav.Item>
        <Nav.Item>
          <Nav.Link eventKey="posts" className="text-dark">Posts</Nav.Link>
        </Nav.Item>
        {profile.isAdmin ? (
          <Nav.Item>
            <Nav.Link eventKey="moderation" className="text-dark">Moderation</Nav.Link>
          </Nav.Item>
        ) : null}
      </Nav>

      {section === 'activity' && activity && (
        <>
          <section className="mb-4" aria-labelledby="period-heading">
            <h2 id="period-heading" className="h6 text-secondary text-uppercase mb-2">Current training period</h2>
            {activity.periods.length === 0 ? (
              <p className="text-secondary small mb-0">No training period covers today.</p>
            ) : (
              <ListGroup>
                {activity.periods.map((period) => {
                  const { percent, leftLabel } = periodProgress(period.StartDate, period.EndDate)
                  return (
                    <ListGroup.Item
                      key={period.Name + period.StartDate}
                      style={{ borderLeft: `4px solid ${period.Calendar_Color}` }}
                    >
                      <div className="d-flex justify-content-between align-items-baseline gap-2">
                        <div className="fw-semibold">{period.Name}</div>
                        <span className="text-secondary small">{leftLabel}</span>
                      </div>
                      <div className="text-secondary small mb-2">
                        {formatDate(period.StartDate)} to {formatDate(period.EndDate)}
                      </div>
                      {/* Progress bar adapted from React-Bootstrap docs: https://react-bootstrap.netlify.app/docs/components/progress/ */}
                      <ProgressBar now={percent} variant="dark" style={{ height: 5 }} aria-label={`${percent}% complete`} />
                    </ListGroup.Item>
                  )
                })}
              </ListGroup>
            )}
          </section>

          <section aria-labelledby="sessions-heading">
            <h2 id="sessions-heading" className="h6 text-secondary text-uppercase mb-2">Recent sessions</h2>
            {activity.sessions.length === 0 ? (
              <p className="text-secondary small mb-0">No sessions scheduled yet.</p>
            ) : (
              <ListGroup as="ul">
                {activity.sessions.map((session) => {
                  const status = sessionStatus(session)
                  return (
                    <ListGroup.Item
                      as="li"
                      className="d-flex justify-content-between align-items-center"
                      style={{ borderLeft: `4px solid ${session.Calendar_Color}` }}
                      key={session.SessionNumber}
                    >
                      <div className="me-auto">
                        <div className="fw-semibold">{session.Name || session.Templates || 'Standalone workouts'}</div>
                        <div className="text-secondary small">
                          {formatDate(session.Date)}
                          {session.Start_Time && ` · ${formatTime(session.Start_Time)} – ${formatTime(session.End_Time)}`}
                          {session.Templates && session.Name !== session.Templates && ` · ${session.Templates}`}
                        </div>
                      </div>
                      <OverlayTrigger placement="top" overlay={<Tooltip id={`status-${session.SessionNumber}`}>{status.label}</Tooltip>}>
                        <span className={`rounded-circle bg-${status.bg}`} style={{ width: 10, height: 10 }}>
                          <span className="visually-hidden">{status.label}</span>
                        </span>
                      </OverlayTrigger>
                    </ListGroup.Item>
                  )
                })}
              </ListGroup>
            )}
          </section>
        </>
      )}

      {section === 'posts' && posts && (
        <section aria-labelledby="my-posts-heading">
          <h2 id="my-posts-heading" className="visually-hidden">My posts</h2>
          {posts.length === 0 && (
            <p className="text-secondary small">You haven't posted yet. Use the Post button to share something.</p>
          )}
          {posts.map((post) => {
            const isOpen = Boolean(openThreads[post.PostNumber])
            const count = Number(post.Comments)
            const threadPost = { PostOwnerUserID: profile.UserID, PostNumber: post.PostNumber }
            const currentUser = { userId: profile.UserID, username: profile.Username, isAdmin: Boolean(profile.isAdmin) }

            return (
              <Card as="article" body className="mb-2" key={post.PostNumber}>
                <p className="mb-1">
                  <strong>@{profile.Username}</strong> <span className="text-secondary">· {formatDateTime(post.CreatedAt)}</span>
                </p>
                <p className="post-body">{post.Body}</p>
                <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
                  <Button
                    variant="outline-secondary"
                    size="sm"
                    aria-expanded={isOpen}
                    onClick={() => toggleThread(post.PostNumber)}
                  >
                    {isOpen ? 'Hide comments' : `Comments (${count})`}
                  </Button>
                  <div className="d-flex gap-2">
                    <Button variant="outline-secondary" size="sm" onClick={() => setEditingPost(post)}>Edit</Button>
                    <Button variant="outline-danger" size="sm" onClick={() => removePost(post)}>Remove</Button>
                  </div>
                </div>

                {isOpen && (
                  <CommentThread
                    post={threadPost}
                    user={currentUser}
                    onCountChange={(delta) => adjustCommentCount(post.PostNumber, delta)}
                    onNotice={setNotice}
                  />
                )}
              </Card>
            )
          })}
        </section>
      )}

      {section === 'moderation' && profile.isAdmin && (
        <section aria-labelledby="moderation-heading">
          <h2 id="moderation-heading" className="visually-hidden">Moderation history</h2>
          <p className="text-secondary small mb-3">
            You can edit or remove other users' posts and comments from Home. Every action is recorded below.
          </p>
          {!moderationLog ? (
            <div className="text-secondary small">
              <Spinner animation="border" size="sm" role="status" className="me-2" />
              Loading moderation history...
            </div>
          ) : moderationLog.length === 0 ? (
            <p className="text-secondary small">No moderation actions recorded yet.</p>
          ) : (
            <ListGroup>
              {moderationLog.map((item) => (
                <ListGroup.Item key={`${item.Kind}-${item.AdminUserID}-${item.OwnerUserID}-${item.ItemNumber}`}>
                  <div className="d-flex justify-content-between align-items-baseline gap-2 mb-1">
                    <div>
                      <Badge bg={item.Status === 'Removed' ? 'danger' : 'secondary'} className="me-2">
                        {item.Status}
                      </Badge>
                      <strong>{item.Kind === 'post' ? 'Post' : 'Comment'} #{item.ItemNumber}</strong>{' '}
                      <span className="text-secondary small">by @{item.OwnerUsername}</span>
                    </div>
                    <span className="text-secondary small">{formatDateTime(item.ActivityAt)}</span>
                  </div>
                  <p className={`small mb-1 ${item.Status === 'Removed' ? 'text-secondary fst-italic' : 'post-body'}`}>
                    {item.Body}
                  </p>
                  <div className="text-secondary small">Moderated by @{item.AdminUsername}</div>
                </ListGroup.Item>
              ))}
            </ListGroup>
          )}
        </section>
      )}

      <PostFormModal
        show={editingPost !== null}
        title="Edit post"
        submitLabel="Save"
        initialValue={editingPost?.Body ?? ''}
        onClose={() => setEditingPost(null)}
        onSave={savePostEdit}
      />

      {/* Settings groups account actions in one modal (https://react-bootstrap.netlify.app/docs/components/modal/ and list-group/), opened from the top bar gear on Profile. */}
      <Modal centered show={showSettings} onHide={onCloseSettings} aria-labelledby="settings-title">
        <Modal.Header closeButton>
          <Modal.Title id="settings-title">Settings</Modal.Title>
        </Modal.Header>
        <Modal.Body className="p-0 overflow-hidden rounded-bottom">
          <ListGroup variant="flush">
            <ListGroup.Item action onClick={openEdit} className="d-flex justify-content-between align-items-center py-3">
              <div>
                <div className="fw-semibold">Edit profile</div>
                <div className="text-secondary small">Change username or birth date</div>
              </div>
              <span className="text-secondary" aria-hidden="true">›</span>
            </ListGroup.Item>
            <ListGroup.Item action onClick={openPassword} className="d-flex justify-content-between align-items-center py-3">
              <div>
                <div className="fw-semibold">Change password</div>
                <div className="text-secondary small">Update your sign-in password</div>
              </div>
              <span className="text-secondary" aria-hidden="true">›</span>
            </ListGroup.Item>
            <ListGroup.Item
              action
              onClick={() => {
                onCloseSettings?.()
                onLogOut?.()
              }}
              className="d-flex align-items-center gap-2 text-danger fw-semibold py-3"
            >
              <img src={logOutIcon} alt="" width="18" height="18" />
              Log out
            </ListGroup.Item>
          </ListGroup>
        </Modal.Body>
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
            <input className="form-control mb-3" id="profile-birth-date" name="birthDate" type="date" min="1900-01-01" max={today} defaultValue={profile.Birth_Date} required />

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
