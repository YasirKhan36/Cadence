import React, { useEffect, useState } from 'react'
import Alert from 'react-bootstrap/Alert'
import Badge from 'react-bootstrap/Badge'
import Button from 'react-bootstrap/Button'
import Card from 'react-bootstrap/Card'
import ListGroup from 'react-bootstrap/ListGroup'
import Spinner from 'react-bootstrap/Spinner'
import { apiRequest } from '../api.js'
import { formatDate, formatDateTime, formatTime } from '../format.js'
import PostFormModal from '../components/PostFormModal.jsx'
import CommentThread from '../components/CommentThread.jsx'
import bikeIcon from '../assets/icons/bike.svg'
import wavesIcon from '../assets/icons/waves.svg'
import footprintsIcon from '../assets/icons/footprints.svg'
import workoutIcon from '../assets/icons/dumbbell.svg'

const PAGE_SIZE = 10

function postKey(post) {
  return `${post.PostOwnerUserID}:${post.PostNumber}`
}

function workoutIconFor(workout) {
  if (workout.kind === 'strength') return workoutIcon
  const label = `${workout.ExerciseName ?? ''} ${workout.CardioType ?? ''}`.toLowerCase()
  if (label.includes('cycl') || label.includes('bike') || label.includes('ride')) return bikeIcon
  if (label.includes('swim') || label.includes('row')) return wavesIcon
  return footprintsIcon
}

function formatSets(sets) {
  if (sets.length === 0) return 'No sets planned yet'
  const summary = sets
    .map((s) => (s.TargetWeight === 0 ? `${s.TargetReps} reps (BW)` : `${s.TargetReps} × ${s.TargetWeight} kg`))
    .join(', ')
  return `${sets.length} ${sets.length === 1 ? 'set' : 'sets'}: ${summary}`
}

export default function Home({ user, refreshKey, onOpenCalendar }) {
  const [nextSession, setNextSession] = useState(null)
  const [sessionLoading, setSessionLoading] = useState(true)
  const [sessionError, setSessionError] = useState('')
  const [completeError, setCompleteError] = useState('')
  const [completing, setCompleting] = useState(false)
  const [sessionAttempt, setSessionAttempt] = useState(0)

  const [posts, setPosts] = useState([])
  const [hasMore, setHasMore] = useState(false)
  const [feedLoading, setFeedLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [feedError, setFeedError] = useState('')
  const [feedAttempt, setFeedAttempt] = useState(0)

  const [openThreads, setOpenThreads] = useState({})
  const [editingPost, setEditingPost] = useState(null)
  const [notice, setNotice] = useState('')

  // 2.1 Load the user's next unfinished scheduled session.
  // Ignore-flag fetch pattern adapted from React docs: https://react.dev/reference/react/useEffect#fetching-data-with-effects
  useEffect(() => {
    let ignore = false
    const today = new Date().toLocaleDateString('en-CA')
    setSessionLoading(true)
    setSessionError('')
    setCompleteError('')
    apiRequest(`/api/next-session?today=${today}`).then((res) => {
      if (ignore) return
      setSessionLoading(false)
      if (!res.ok) {
        setSessionError(res.error)
        return
      }
      setNextSession(res.data)
    })
    return () => {
      ignore = true
    }
  }, [sessionAttempt])

  // 2.2 Load the latest community posts.
  useEffect(() => {
    let ignore = false
    setFeedLoading(true)
    setFeedError('')
    apiRequest(`/api/posts?limit=${PAGE_SIZE}&offset=0`).then((res) => {
      if (ignore) return
      setFeedLoading(false)
      if (!res.ok) {
        setFeedError(res.error)
        return
      }
      setPosts(res.data.posts)
      setHasMore(res.data.hasMore)
    })
    return () => {
      ignore = true
    }
  }, [refreshKey, feedAttempt])

  async function loadMorePosts() {
    setLoadingMore(true)
    setFeedError('')
    const res = await apiRequest(`/api/posts?limit=${PAGE_SIZE}&offset=${posts.length}`)
    setLoadingMore(false)
    if (!res.ok) {
      setFeedError(res.error)
      return
    }
    setPosts((current) => {
      const seen = new Set(current.map(postKey))
      const extra = res.data.posts.filter((p) => !seen.has(postKey(p)))
      return [...current, ...extra]
    })
    setHasMore(res.data.hasMore)
  }

  function toggleThread(post) {
    const key = postKey(post)
    setOpenThreads((current) => ({ ...current, [key]: !current[key] }))
  }

  function adjustCommentCount(post, delta) {
    const key = postKey(post)
    setPosts((current) => current.map((item) => (
      postKey(item) === key
        ? { ...item, CommentCount: Math.max(0, Number(item.CommentCount) + delta) }
        : item
    )))
  }

  // 2.6 / 5.2 Save an edited post (own post or moderator edit).
  async function savePostEdit(body) {
    const isOwn = editingPost.PostOwnerUserID === user.userId
    const url = isOwn
      ? `/api/posts/${editingPost.PostNumber}`
      : `/api/admin/posts/${editingPost.PostOwnerUserID}/${editingPost.PostNumber}`

    const res = await apiRequest(url, { method: 'PUT', body: { body } })
    if (!res.ok) {
      return { error: res.error }
    }

    const key = postKey(editingPost)
    setPosts((current) => current.map((item) => (
      postKey(item) === key ? { ...item, Body: body } : item
    )))
    setNotice(isOwn ? 'Post updated.' : `Moderated @${editingPost.Username}'s post.`)
    return { ok: true }
  }

  // 2.6 / 5.2 + 5.4 Remove own post or remove another user's post as admin.
  async function removePost(post) {
    const isOwn = post.PostOwnerUserID === user.userId
    const prompt = isOwn
      ? 'Remove this post? It will disappear from the feed.'
      : `Remove @${post.Username}'s post? It will disappear from the feed and your moderation action will be recorded.`
    if (!window.confirm(prompt)) return

    const url = isOwn
      ? `/api/posts/${post.PostNumber}`
      : `/api/admin/posts/${post.PostOwnerUserID}/${post.PostNumber}`

    const res = await apiRequest(url, { method: 'DELETE' })
    if (!res.ok) {
      setFeedError(res.error)
      return
    }

    const key = postKey(post)
    setPosts((current) => current.filter((item) => postKey(item) !== key))
    setNotice(isOwn ? 'Post removed.' : `Removed @${post.Username}'s post (recorded).`)
  }

  // 4.6 One-click mark complete via sp_complete_session stored procedure.
  async function markSessionComplete() {
    if (!nextSession) return
    setCompleting(true)
    setCompleteError('')
    const res = await apiRequest(`/api/sessions/${nextSession.SessionNumber}/complete`, {
      method: 'POST',
    })
    setCompleting(false)
    if (!res.ok) {
      setCompleteError(res.error)
      return
    }
    setNotice('Session marked complete.')
    setSessionAttempt((n) => n + 1) // Re-fetch so the card advances to the next upcoming session.
  }

  return (
    <>
      {notice && (
        <Alert variant="success" onClose={() => setNotice('')} dismissible>
          {notice}
        </Alert>
      )}

      <section aria-labelledby="session-heading">
        <h1 id="session-heading">Next session</h1>

        {sessionLoading ? (
          <Card as="article" body className="text-secondary">
            <Spinner animation="border" size="sm" role="status" className="me-2" />
            Loading next session...
          </Card>
        ) : sessionError ? (
          <Alert variant="danger" className="d-flex justify-content-between align-items-center gap-2">
            <span>{sessionError}</span>
            <Button variant="outline-danger" size="sm" onClick={() => setSessionAttempt((n) => n + 1)}>
              Retry
            </Button>
          </Alert>
        ) : !nextSession ? (
          <Card as="article" body>
            <p className="text-secondary mb-2">No upcoming sessions scheduled.</p>
            <div>
              <Button variant="outline-secondary" size="sm" onClick={onOpenCalendar}>
                Open Calendar
              </Button>
            </div>
          </Card>
        ) : (
          <Card as="article" body>
            <div className="d-flex justify-content-between align-items-start gap-2 mb-1">
              <div>
                <div className="d-flex align-items-center gap-2 text-secondary mb-1">
                  <span
                    className="rounded-circle flex-shrink-0"
                    style={{ width: 10, height: 10, background: nextSession.Calendar_Color }}
                    aria-hidden="true"
                  />
                  <span>
                    {formatDate(nextSession.Date)}
                    {nextSession.Start_Time && ` · ${formatTime(nextSession.Start_Time)} – ${formatTime(nextSession.End_Time)}`}
                  </span>
                </div>
                <h2 className="h4 mb-1">{nextSession.Name || 'Workout session'}</h2>
              </div>
              <Button
                variant="outline-success"
                size="sm"
                onClick={markSessionComplete}
                disabled={completing}
              >
                {completing ? 'Saving...' : 'Mark complete'}
              </Button>
            </div>
            {completeError && (
              <Alert variant="danger" className="py-2 small mb-2" onClose={() => setCompleteError('')} dismissible>
                {completeError}
              </Alert>
            )}
            {nextSession.Templates && <p className="text-secondary mb-2">Templates: {nextSession.Templates}</p>}
            {nextSession.PeriodName && (
              <p className="text-secondary mb-2">Training block: {nextSession.PeriodName}</p>
            )}
            <details>
              <summary>
                View session ({nextSession.workouts.length}{' '}
                {nextSession.workouts.length === 1 ? 'exercise' : 'exercises'})
              </summary>
              {nextSession.workouts.length === 0 ? (
                <p className="text-secondary small mb-0">No exercises added to this session yet.</p>
              ) : (
                <ListGroup variant="flush" className="mt-1">
                  {nextSession.workouts.map((workout, index) => (
                    <ListGroup.Item
                      key={`${workout.TemplateOrder}-${workout.WorkoutOrder}-${workout.WorkoutID}-${index}`}
                      className="px-0"
                    >
                      <div className="d-flex align-items-start gap-2">
                        <img
                          src={workoutIconFor(workout)}
                          alt=""
                          width="16"
                          height="16"
                          className="mt-1 flex-shrink-0"
                        />
                        <div>
                          <div className="fw-semibold">
                            {workout.Name}
                            {workout.ExerciseName && workout.ExerciseName !== workout.Name && (
                              <span className="text-secondary fw-normal"> · {workout.ExerciseName}</span>
                            )}
                          </div>
                          <div className="text-secondary small">
                            {workout.kind === 'cardio'
                              ? `${workout.CardioType} · ${workout.TargetDuration} min`
                              : formatSets(workout.sets)}
                          </div>
                        </div>
                      </div>
                    </ListGroup.Item>
                  ))}
                </ListGroup>
              )}
            </details>
          </Card>
        )}
      </section>

      <section className="community" aria-labelledby="community-heading">
        <div className="d-flex justify-content-between align-items-center mb-2">
          <h2 id="community-heading" className="mb-0">Community</h2>
          {user.isAdmin && <Badge bg="secondary">Moderator view</Badge>}
        </div>

        {feedError && (
          <Alert variant="danger" className="d-flex justify-content-between align-items-center gap-2">
            <span>{feedError}</span>
            <Button variant="outline-danger" size="sm" onClick={() => setFeedAttempt((n) => n + 1)}>
              Retry
            </Button>
          </Alert>
        )}

        {feedLoading ? (
          <Card as="article" body className="text-secondary">
            <Spinner animation="border" size="sm" role="status" className="me-2" />
            Loading community feed...
          </Card>
        ) : posts.length === 0 ? (
          <Card as="article" body className="text-secondary">
            No posts yet. Use the Post button to share something.
          </Card>
        ) : (
          <>
            {posts.map((post) => {
              const key = postKey(post)
              const isOwn = post.PostOwnerUserID === user.userId
              const canModerate = !isOwn && user.isAdmin
              const isOpen = Boolean(openThreads[key])
              const count = Number(post.CommentCount)

              return (
                <Card as="article" body className="mb-2" key={key}>
                  <div className="d-flex justify-content-between align-items-baseline gap-2 mb-1">
                    <p className="mb-0">
                      <strong>@{post.Username}</strong>{' '}
                      <span className="text-secondary">· {formatDateTime(post.CreatedAt)}</span>
                    </p>
                    {canModerate && <Badge bg="secondary" className="fw-normal">Mod</Badge>}
                  </div>
                  <p className="post-body">{post.Body}</p>
                  <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
                    <Button
                      variant="outline-secondary"
                      size="sm"
                      aria-expanded={isOpen}
                      onClick={() => toggleThread(post)}
                    >
                      {isOpen ? 'Hide comments' : `Comments (${count})`}
                    </Button>
                    {(isOwn || canModerate) && (
                      <div className="d-flex gap-2">
                        <Button variant="outline-secondary" size="sm" onClick={() => setEditingPost(post)}>
                          Edit
                        </Button>
                        <Button variant="outline-danger" size="sm" onClick={() => removePost(post)}>
                          Remove
                        </Button>
                      </div>
                    )}
                  </div>

                  {isOpen && (
                    <CommentThread
                      post={post}
                      user={user}
                      onCountChange={(delta) => adjustCommentCount(post, delta)}
                      onNotice={setNotice}
                    />
                  )}
                </Card>
              )
            })}

            {hasMore && (
              <div className="text-center mt-3">
                <Button variant="outline-secondary" size="sm" onClick={loadMorePosts} disabled={loadingMore}>
                  {loadingMore ? 'Loading...' : 'Load older posts'}
                </Button>
              </div>
            )}
          </>
        )}
      </section>

      <PostFormModal
        show={editingPost !== null}
        title={editingPost && editingPost.PostOwnerUserID !== user.userId ? 'Edit post (Moderator)' : 'Edit post'}
        submitLabel="Save"
        initialValue={editingPost?.Body ?? ''}
        onClose={() => setEditingPost(null)}
        onSave={savePostEdit}
      />
    </>
  )
}
