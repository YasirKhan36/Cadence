import React, { useEffect, useRef, useState } from 'react'
import Alert from 'react-bootstrap/Alert'
import Badge from 'react-bootstrap/Badge'
import Button from 'react-bootstrap/Button'
import Spinner from 'react-bootstrap/Spinner'
import { apiRequest } from '../api.js'
import { formatDateTime } from '../format.js'
import EmojiButton, { insertEmojiAtCursor } from './EmojiButton.jsx'

function commentKey(userId, commentNumber) {
  return `${userId}:${commentNumber}`
}

// Build a reply tree from ParentCommentUserID / ParentCommentNumber keys.
function buildCommentTree(comments) {
  const byKey = new Map()
  const roots = []

  for (const comment of comments) {
    byKey.set(commentKey(comment.UserID, comment.CommentNumber), { ...comment, replies: [] })
  }

  for (const node of byKey.values()) {
    const parentKey = node.ParentCommentUserID
      ? commentKey(node.ParentCommentUserID, node.ParentCommentNumber)
      : null
    const parent = parentKey ? byKey.get(parentKey) : null
    if (parent) {
      parent.replies.push(node)
    } else {
      roots.push(node)
    }
  }

  return roots
}

// 2.4, 2.5, 2.6, 5.3, 5.5 Threaded comments for a single post.
export default function CommentThread({ post, user, onCountChange, onNotice }) {
  const [comments, setComments] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [newBody, setNewBody] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [replyingTo, setReplyingTo] = useState(null)
  const [replyBody, setReplyBody] = useState('')
  const [editing, setEditing] = useState(null)
  const [editBody, setEditBody] = useState('')
  const [actionBusy, setActionBusy] = useState(false)
  const newInputRef = useRef(null)
  const replyInputRef = useRef(null)
  const editInputRef = useRef(null)

  useEffect(() => {
    let ignore = false
    setLoading(true)
    setError('')
    apiRequest(`/api/posts/${post.PostOwnerUserID}/${post.PostNumber}/comments`).then((res) => {
      if (ignore) return
      setLoading(false)
      if (!res.ok) {
        setError(res.error)
        return
      }
      setComments(res.data)
    })
    return () => {
      ignore = true
    }
  }, [post.PostOwnerUserID, post.PostNumber])

  async function addComment(e, parent = null) {
    e.preventDefault()
    const raw = parent ? replyBody : newBody
    const trimmed = raw.trim()
    if (!trimmed) {
      setError('Comment cannot be empty')
      return
    }

    setSubmitting(true)
    setError('')
    const payload = parent
      ? { body: trimmed, parentCommentUserId: parent.UserID, parentCommentNumber: parent.CommentNumber }
      : { body: trimmed }

    const res = await apiRequest(`/api/posts/${post.PostOwnerUserID}/${post.PostNumber}/comments`, {
      method: 'POST',
      body: payload,
    })
    setSubmitting(false)

    if (!res.ok) {
      setError(res.error)
      return
    }

    setComments((current) => [...(current ?? []), res.data])
    onCountChange(1)
    if (parent) {
      setReplyingTo(null)
      setReplyBody('')
    } else {
      setNewBody('')
    }
  }

  async function saveEdit(e, comment) {
    e.preventDefault()
    const trimmed = editBody.trim()
    if (!trimmed) {
      setError('Comment cannot be empty')
      return
    }

    const isOwn = comment.UserID === user.userId
    const url = isOwn
      ? `/api/comments/${comment.CommentNumber}`
      : `/api/admin/comments/${comment.UserID}/${comment.CommentNumber}`

    setActionBusy(true)
    setError('')
    const res = await apiRequest(url, { method: 'PUT', body: { body: trimmed } })
    setActionBusy(false)

    if (!res.ok) {
      setError(res.error)
      return
    }

    setComments((current) => current.map((item) => (
      item.UserID === comment.UserID && item.CommentNumber === comment.CommentNumber
        ? { ...item, Body: trimmed }
        : item
    )))
    setEditing(null)
    setEditBody('')
    onNotice(isOwn ? 'Comment updated.' : `Moderated @${comment.Username}'s comment.`)
  }

  async function removeComment(comment) {
    const isOwn = comment.UserID === user.userId
    const prompt = isOwn
      ? 'Remove this comment? Replies to it will stay visible.'
      : `Remove @${comment.Username}'s comment? It will show as [removed] and your moderation action will be recorded.`
    if (!window.confirm(prompt)) return

    const url = isOwn
      ? `/api/comments/${comment.CommentNumber}`
      : `/api/admin/comments/${comment.UserID}/${comment.CommentNumber}`

    setActionBusy(true)
    setError('')
    const res = await apiRequest(url, { method: 'DELETE' })
    setActionBusy(false)

    if (!res.ok) {
      setError(res.error)
      return
    }

    setComments((current) => current.map((item) => (
      item.UserID === comment.UserID && item.CommentNumber === comment.CommentNumber
        ? { ...item, Body: '[removed]', isDeleted: true }
        : item
    )))
    onCountChange(-1)
    if (replyingTo && replyingTo.UserID === comment.UserID && replyingTo.CommentNumber === comment.CommentNumber) {
      setReplyingTo(null)
    }
    if (editing && editing.UserID === comment.UserID && editing.CommentNumber === comment.CommentNumber) {
      setEditing(null)
    }
    onNotice(isOwn ? 'Comment removed.' : `Removed @${comment.Username}'s comment (recorded).`)
  }

  function renderNode(comment, depth = 0) {
    const key = commentKey(comment.UserID, comment.CommentNumber)
    const isOwn = comment.UserID === user.userId
    const canModerate = !isOwn && user.isAdmin
    const isReplying = replyingTo && commentKey(replyingTo.UserID, replyingTo.CommentNumber) === key
    const isEditing = editing && commentKey(editing.UserID, editing.CommentNumber) === key
    // Cap indentation at 3 levels so deep reply chains stay readable on narrow screens.
    const indentClass = depth > 0 && depth <= 3 ? 'ms-3 ps-2 border-start' : ''

    return (
      <div key={key} className={`${indentClass} mt-2`}>
        {comment.isDeleted ? (
          <p className="text-secondary fst-italic small mb-1">[removed]</p>
        ) : (
          <div className="bg-light rounded p-2">
            <div className="d-flex justify-content-between align-items-baseline gap-2 mb-1">
              <span className="small">
                <strong>@{comment.Username}</strong>{' '}
                <span className="text-secondary">· {formatDateTime(comment.CreatedAt)}</span>
              </span>
              {canModerate && <Badge bg="secondary" className="fw-normal">Mod</Badge>}
            </div>

            {isEditing ? (
              <form onSubmit={(e) => saveEdit(e, comment)}>
                <textarea
                  ref={editInputRef}
                  className="form-control form-control-sm mb-2"
                  rows="2"
                  maxLength={2000}
                  value={editBody}
                  onChange={(e) => setEditBody(e.target.value)}
                  disabled={actionBusy}
                  required
                />
                <div className="d-flex align-items-center gap-2">
                  <Button variant="dark" size="sm" type="submit" disabled={actionBusy}>
                    {actionBusy ? 'Saving...' : 'Save'}
                  </Button>
                  <Button variant="outline-secondary" size="sm" onClick={() => setEditing(null)} disabled={actionBusy}>
                    Cancel
                  </Button>
                  <EmojiButton
                    onSelect={(emoji) => setEditBody((current) => insertEmojiAtCursor(editInputRef.current, current, emoji, 2000))}
                    disabled={actionBusy}
                  />
                </div>
              </form>
            ) : (
              <>
                <p className="post-body small mb-1">{comment.Body}</p>
                <div className="d-flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="btn btn-link btn-sm p-0 text-secondary text-decoration-none"
                    onClick={() => {
                      setError('')
                      setEditing(null)
                      setReplyingTo(isReplying ? null : comment)
                      setReplyBody('')
                    }}
                    disabled={actionBusy}
                  >
                    Reply
                  </button>
                  {(isOwn || canModerate) && (
                    <>
                      <button
                        type="button"
                        className="btn btn-link btn-sm p-0 text-secondary text-decoration-none"
                        onClick={() => {
                          setError('')
                          setReplyingTo(null)
                          setEditing(comment)
                          setEditBody(comment.Body)
                        }}
                        disabled={actionBusy}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="btn btn-link btn-sm p-0 text-danger text-decoration-none"
                        onClick={() => removeComment(comment)}
                        disabled={actionBusy}
                      >
                        Remove
                      </button>
                    </>
                  )}
                </div>
              </>
            )}

            {isReplying && (
              <form className="mt-2" onSubmit={(e) => addComment(e, comment)}>
                <label className="visually-hidden" htmlFor={`reply-${key}`}>Reply to @{comment.Username}</label>
                <textarea
                  ref={replyInputRef}
                  id={`reply-${key}`}
                  className="form-control form-control-sm mb-2"
                  rows="2"
                  maxLength={2000}
                  placeholder={`Reply to @${comment.Username}...`}
                  value={replyBody}
                  onChange={(e) => setReplyBody(e.target.value)}
                  disabled={submitting}
                  required
                />
                <div className="d-flex align-items-center gap-2">
                  <Button variant="dark" size="sm" type="submit" disabled={submitting}>
                    {submitting ? 'Replying...' : 'Reply'}
                  </Button>
                  <Button
                    variant="outline-secondary"
                    size="sm"
                    onClick={() => {
                      setReplyingTo(null)
                      setReplyBody('')
                    }}
                    disabled={submitting}
                  >
                    Cancel
                  </Button>
                  <EmojiButton
                    onSelect={(emoji) => setReplyBody((current) => insertEmojiAtCursor(replyInputRef.current, current, emoji, 2000))}
                    disabled={submitting}
                  />
                </div>
              </form>
            )}
          </div>
        )}

        {comment.replies.map((reply) => renderNode(reply, depth + 1))}
      </div>
    )
  }

  const tree = comments ? buildCommentTree(comments) : []

  return (
    <div className="mt-3 pt-2 border-top">
      {error && (
        <Alert variant="danger" className="py-2 small" onClose={() => setError('')} dismissible>
          {error}
        </Alert>
      )}

      {loading ? (
        <div className="d-flex align-items-center gap-2 text-secondary small py-1">
          <Spinner animation="border" size="sm" role="status" /> Loading comments...
        </div>
      ) : comments !== null ? (
        <>
          {tree.length === 0 && <p className="text-secondary small mb-2">No comments yet. Start the conversation.</p>}
          {tree.map((comment) => renderNode(comment))}

          <form className="mt-3" onSubmit={(e) => addComment(e)}>
            <label className="visually-hidden" htmlFor={`comment-input-${post.PostOwnerUserID}-${post.PostNumber}`}>
              Add a comment
            </label>
            <div className="d-flex align-items-center gap-2">
              <input
                ref={newInputRef}
                id={`comment-input-${post.PostOwnerUserID}-${post.PostNumber}`}
                className="form-control form-control-sm"
                placeholder="Write a comment..."
                maxLength={2000}
                value={newBody}
                onChange={(e) => setNewBody(e.target.value)}
                disabled={submitting}
                required
              />
              <EmojiButton
                onSelect={(emoji) => setNewBody((current) => insertEmojiAtCursor(newInputRef.current, current, emoji, 2000))}
                disabled={submitting}
              />
              <Button variant="dark" size="sm" type="submit" disabled={submitting}>
                {submitting ? 'Posting...' : 'Comment'}
              </Button>
            </div>
          </form>
        </>
      ) : null}
    </div>
  )
}
