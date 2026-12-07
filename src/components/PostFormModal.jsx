import React, { useEffect, useRef, useState } from 'react'
import Alert from 'react-bootstrap/Alert'
import Button from 'react-bootstrap/Button'
import Modal from 'react-bootstrap/Modal'
import EmojiButton, { insertEmojiAtCursor } from './EmojiButton.jsx'

// Shared modal for publishing a new post (App) and editing a post (Home and Profile).
export default function PostFormModal({
  show,
  title,
  submitLabel,
  initialValue = '',
  onClose,
  onSave,
}) {
  const [body, setBody] = useState(initialValue)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const textareaRef = useRef(null)
  const modalBodyRef = useRef(null)

  useEffect(() => {
    if (show) {
      setBody(initialValue)
      setError('')
      setSaving(false)
    }
  }, [show, initialValue])

  function handleEmoji(emoji) {
    setBody((current) => insertEmojiAtCursor(textareaRef.current, current, emoji, 5000))
  }

  async function handleSubmit(e) {
    e.preventDefault()
    const trimmed = body.trim()
    if (!trimmed) {
      setError('Post cannot be empty')
      return
    }

    setSaving(true)
    setError('')
    const result = await onSave(trimmed)
    setSaving(false)

    if (result?.error) {
      setError(result.error)
      return
    }
    onClose()
  }

  return (
    <Modal centered show={show} onHide={saving ? undefined : onClose} aria-labelledby="post-modal-title">
      <form onSubmit={handleSubmit}>
        <Modal.Header closeButton={!saving}>
          <Modal.Title id="post-modal-title">{title}</Modal.Title>
        </Modal.Header>
        <Modal.Body ref={modalBodyRef}>
          <div className="d-flex justify-content-between align-items-center mb-2">
            <label className="form-label mb-0" htmlFor="post-modal-body">What would you like to share?</label>
            <EmojiButton
              onSelect={handleEmoji}
              disabled={saving}
              placement="bottom-end"
              container={modalBodyRef}
            />
          </div>
          <textarea
            ref={textareaRef}
            className="form-control"
            id="post-modal-body"
            name="body"
            rows="4"
            maxLength={5000}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            disabled={saving}
            required
          />
          {error && <Alert variant="danger" className="mt-3 mb-0 py-2">{error}</Alert>}
        </Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button variant="dark" type="submit" disabled={saving}>
            {saving ? 'Saving...' : submitLabel}
          </Button>
        </Modal.Footer>
      </form>
    </Modal>
  )
}
