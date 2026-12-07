import React, { Suspense, lazy, useId, useRef, useState } from 'react'
import Button from 'react-bootstrap/Button'
import Overlay from 'react-bootstrap/Overlay'
import Popover from 'react-bootstrap/Popover'
import Spinner from 'react-bootstrap/Spinner'
import smileIcon from '../assets/icons/smile.svg'

const EmojiPicker = lazy(() => import('emoji-picker-react'))

// Insert an emoji at the textbox cursor (or replace selected text) and keep focus in the field.
export function insertEmojiAtCursor(input, value, emoji, maxLength) {
  const start = input?.selectionStart ?? value.length
  const end = input?.selectionEnd ?? value.length
  const next = value.slice(0, start) + emoji + value.slice(end)
  if (maxLength && next.length > maxLength) {
    return value
  }
  const cursor = start + emoji.length
  if (input) {
    requestAnimationFrame(() => {
      input.focus()
      input.setSelectionRange(cursor, cursor)
    })
  }
  return next
}

// Reusable emoji picker button using React-Bootstrap Overlay + emoji-picker-react.
export default function EmojiButton({
  onSelect,
  disabled = false,
  placement = 'top-end',
  container,
}) {
  const [open, setOpen] = useState(false)
  const buttonRef = useRef(null)
  const popoverId = useId()

  function handleEmojiClick(emojiData) {
    onSelect(emojiData.emoji)
    setOpen(false)
  }

  function handleKeyDown(e) {
    if (e.key === 'Escape' && open) {
      e.stopPropagation()
      setOpen(false)
    }
  }

  return (
    <>
      <Button
        ref={buttonRef}
        type="button"
        variant="outline-secondary"
        size="sm"
        aria-label="Insert emoji"
        aria-expanded={open}
        title="Insert emoji"
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
      >
        <img src={smileIcon} alt="" width="16" height="16" />
      </Button>

      <Overlay
        target={buttonRef.current}
        show={open}
        placement={placement}
        container={container}
        rootClose
        onHide={() => setOpen(false)}
      >
        <Popover
          id={popoverId}
          className="border-0 shadow"
          style={{ maxWidth: 'none', zIndex: 1080 }}
          onKeyDown={handleKeyDown}
        >
          <Popover.Body className="p-0">
            {open && (
              <Suspense
                fallback={
                  <div className="p-3 text-secondary small">
                    <Spinner animation="border" size="sm" role="status" className="me-2" />
                    Loading emojis...
                  </div>
                }
              >
                <EmojiPicker
                  emojiStyle="native"
                  lazyLoadEmojis
                  skinTonesDisabled={false}
                  previewConfig={{ showPreview: false }}
                  width="min(320px, calc(100vw - 32px))"
                  height={340}
                  onEmojiClick={handleEmojiClick}
                />
              </Suspense>
            )}
          </Popover.Body>
        </Popover>
      </Overlay>
    </>
  )
}
