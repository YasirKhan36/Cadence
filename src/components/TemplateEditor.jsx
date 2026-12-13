import React, { useState } from 'react'
import { Alert, Button, Form, Modal } from 'react-bootstrap'
import { apiRequest } from '../api.js'

export default function TemplateEditor({ template, workouts, onClose, onSaved }) {
  const [name, setName] = useState(template.Name ?? '')
  const [ids, setIds] = useState(template.workoutIds ?? [])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const number = template.TemplateNumber

  function move(index, offset) {
    const next = [...ids]
    const [workoutId] = next.splice(index, 1)
    next.splice(index + offset, 0, workoutId)
    setIds(next)
  }
  async function submit(method) {
    if (busy) return
    if (method === 'DELETE' && !window.confirm('Archive this template? Scheduled sessions will keep their link.')) return
    setBusy(true)
    const result = await apiRequest(number ? `/api/templates/${number}` : '/api/templates', {
      method, body: method === 'DELETE' ? undefined : { name, workoutIds: ids },
    })
    if (result.ok) onSaved(method === 'DELETE' ? 'Template archived.' : 'Template saved.')
    else { setError(result.error); setBusy(false) }
  }

  return <Modal centered show onHide={busy ? undefined : onClose} aria-labelledby="template-title">
    <Form onSubmit={e => { e.preventDefault(); submit(number ? 'PUT' : 'POST') }}>
      <Modal.Header closeButton={!busy}><Modal.Title id="template-title">{number ? 'Edit template' : 'Create template'}</Modal.Title></Modal.Header>
      <Modal.Body><fieldset disabled={busy}>
        <Form.Group controlId="template-name"><Form.Label>Template name</Form.Label>
          <Form.Control required maxLength={120} value={name} onChange={e => setName(e.target.value)} />
        </Form.Group>
        <Form.Group controlId="template-workout" className="my-3"><Form.Label>Add a saved workout</Form.Label>
          <Form.Select value="" onChange={e => setIds([...ids, Number(e.target.value)])}>
            <option value="" disabled>Choose a workout</option>
            {workouts.filter(w => !ids.includes(w.id)).map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
          </Form.Select>
        </Form.Group>
        <ol>{ids.map((id, index) => {
          const title = workouts.find(w => w.id === id)?.name ?? `Workout ${id}`
          return <li className="mb-2" key={id}><strong>{title}</strong>
            <div className="d-flex gap-1">
              <Button size="sm" variant="outline-secondary" aria-label={`Move ${title} up`} disabled={!index} onClick={() => move(index, -1)}>Up</Button>
              <Button size="sm" variant="outline-secondary" aria-label={`Move ${title} down`} disabled={index === ids.length - 1} onClick={() => move(index, 1)}>Down</Button>
              <Button size="sm" variant="outline-danger" aria-label={`Remove ${title}`} onClick={() => setIds(ids.filter(item => item !== id))}>Remove</Button>
            </div>
          </li>
        })}</ol>
      </fieldset>{error && <Alert variant="danger">{error}</Alert>}</Modal.Body>
      <Modal.Footer>
        {number && <Button variant="outline-danger" className="me-auto" disabled={busy} onClick={() => submit('DELETE')}>Archive</Button>}
        <Button variant="outline-secondary" disabled={busy} onClick={onClose}>Cancel</Button>
        <Button variant="dark" type="submit" disabled={busy}>Save template</Button>
      </Modal.Footer>
    </Form>
  </Modal>
}
