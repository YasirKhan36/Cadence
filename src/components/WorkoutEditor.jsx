import React, { useState } from 'react'
import Alert from 'react-bootstrap/Alert'
import Button from 'react-bootstrap/Button'
import Form from 'react-bootstrap/Form'
import Modal from 'react-bootstrap/Modal'
import { apiRequest } from '../api.js'

export default function WorkoutEditor({ initial, onClose, onSaved }) {
  const [draft, setDraft] = useState(initial)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const editing = Boolean(initial.id)

  function change(field, value) {
    setDraft(current => ({ ...current, [field]: value }))
  }

  function changeSet(index, field, value) {
    change('sets', draft.sets.map((set, i) => i === index ? { ...set, [field]: value } : set))
  }

  // Save the ordered set list together so the server can commit the whole edit at once.
  async function save(event) {
    event.preventDefault()
    if (saving) return
    setSaving(true)
    setError('')
    const { exerciseId, name, description, kind, cardioType, duration, sets } = draft
    const targets = kind === 'cardio'
      ? { cardioType, duration }
      : { sets: sets.map(set => ({ reps: Number(set.reps), weight: set.weight })) }
    const result = await apiRequest(editing ? `/api/workouts/${initial.id}` : '/api/workouts', {
      method: editing ? 'PUT' : 'POST',
      body: { exerciseId, name, description, kind, ...targets },
    })
    if (result.ok) {
      onSaved(name.trim())
    } else {
      setError(result.error)
      setSaving(false)
    }
  }

  return (
    <Modal show centered onHide={saving ? undefined : onClose} aria-labelledby="workout-editor-title">
      <Form onSubmit={save}>
        <Modal.Header closeButton={!saving}>
          <Modal.Title id="workout-editor-title">{editing ? 'Edit workout' : 'Create workout'}</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <fieldset disabled={saving}>
            <legend className="h6">{draft.exerciseName}</legend>
            <Form.Group controlId="workout-name" className="mb-3">
              <Form.Label>Workout name</Form.Label>
              <Form.Control required maxLength={120} value={draft.name} onChange={e => change('name', e.target.value)} />
            </Form.Group>
            <Form.Group controlId="workout-description" className="mb-3">
              <Form.Label>Description (optional)</Form.Label>
              <Form.Control as="textarea" rows={2} value={draft.description} onChange={e => change('description', e.target.value)} />
            </Form.Group>
            <Form.Group controlId="workout-kind" className="mb-3">
              <Form.Label>Training type</Form.Label>
              <Form.Select required disabled={editing} value={draft.kind} onChange={e => change('kind', e.target.value)}>
                <option value="" disabled>Choose a type</option>
                <option value="cardio">Cardio</option>
                <option value="strength">Strength</option>
              </Form.Select>
            </Form.Group>
            {draft.kind === 'cardio' && (
              <div className="row g-2">
                <Form.Group controlId="workout-activity" className="col-sm-6">
                  <Form.Label>Cardio activity</Form.Label>
                  <Form.Control required maxLength={60} value={draft.cardioType} onChange={e => change('cardioType', e.target.value)} />
                </Form.Group>
                <Form.Group controlId="workout-duration" className="col-sm-6">
                  <Form.Label>Duration (min)</Form.Label>
                  <Form.Control required type="number" min="0.01" max="9999999.99" step="0.01" value={draft.duration} onChange={e => change('duration', e.target.value)} />
                </Form.Group>
              </div>
            )}
            {draft.kind === 'strength' && (
              <>
                {draft.sets.map((set, index) => (
                  <fieldset className="mb-3" key={index}>
                    <legend className="h6">Set {index + 1}</legend>
                    <div className="d-flex align-items-end gap-2">
                      <Form.Group controlId={`reps-${index}`}>
                        <Form.Label>Reps</Form.Label>
                        <Form.Control required type="number" min="1" max="2147483647" step="1" value={set.reps} onChange={e => changeSet(index, 'reps', e.target.value)} />
                      </Form.Group>
                      <Form.Group controlId={`weight-${index}`}>
                        <Form.Label>Weight (kg)</Form.Label>
                        <Form.Control required type="number" min="0" max="9999999.99" step="0.01" value={set.weight} onChange={e => changeSet(index, 'weight', e.target.value)} />
                      </Form.Group>
                      <Button variant="outline-secondary" disabled={draft.sets.length === 1} aria-label={`Remove set ${index + 1}`} onClick={() => change('sets', draft.sets.filter((_, i) => i !== index))}>Remove</Button>
                    </div>
                  </fieldset>
                ))}
                <Button variant="outline-dark" onClick={() => change('sets', [...draft.sets, { reps: '', weight: '0' }])}>Add set</Button>
              </>
            )}
          </fieldset>
          {error && <Alert variant="danger" className="mt-3 mb-0">{error}</Alert>}
        </Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" disabled={saving} onClick={onClose}>Cancel</Button>
          <Button variant="dark" type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save workout'}</Button>
        </Modal.Footer>
      </Form>
    </Modal>
  )
}
