import React, { useEffect, useState } from 'react'
import { Badge, Button, Col, Form, Modal, Row } from 'react-bootstrap'
import { apiRequest } from '../api.js'

// Selection order is the order shown on Home. Removing a link keeps the saved workout or template.
function PlanChoices({ label, options, selected, onChange, readOnly, emptyMessage }) {
  return (
    <fieldset className="mb-3">
      <legend className="h6">{label}</legend>
      {selected.length > 0 && (
        <ol className="ps-4">
          {selected.map(id => {
            const name = options.find(item => item.id === id)?.name ?? `#${id}`
            return <li key={id}>{name} {!readOnly && <Button size="sm" variant="link" aria-label={`Remove ${name}`}
              onClick={() => onChange(selected.filter(item => item !== id))}>Remove</Button>}</li>
          })}
        </ol>
      )}
      {options.length === 0 && <p className="small text-secondary">{emptyMessage}</p>}
      {!readOnly && options.length > 0 && <Form.Select aria-label={`Add from ${label.toLowerCase()}`} value=""
        onChange={event => onChange([...selected, Number(event.target.value)])}>
        <option value="" disabled>Choose from {label.toLowerCase()}</option>
        {options.filter(item => !item.archived && !selected.includes(item.id)).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </Form.Select>}
    </fieldset>
  )
}

export default function SessionEditor({ sessionData, onClose, onSaved }) {
  const { id } = sessionData
  const [name, setName] = useState(sessionData.sessionName ?? '')
  const [date, setDate] = useState(sessionData.date)
  const [allDay, setAllDay] = useState(sessionData.isAllDay ?? false)
  const [startTime, setStartTime] = useState(sessionData.startTime?.slice(0, 5) ?? '09:00')
  const [endTime, setEndTime] = useState(sessionData.endTime?.slice(0, 5) ?? '10:00')
  const [color, setColor] = useState(sessionData.color ?? '#2900be')
  const [selectedPeriod, setSelectedPeriod] = useState(sessionData.periodNumber ?? '')
  const [periods, setPeriods] = useState([])
  const [workoutIds, setWorkoutIds] = useState(sessionData.workoutIds ?? [])
  const [templateNumbers, setTemplateNumbers] = useState((sessionData.templates ?? []).map(t => t.id))
  const [options, setOptions] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const [loadError, setLoadError] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let ignore = false
    setLoadError('')
    Promise.all([apiRequest('/api/workouts'), apiRequest('/api/templates')]).then(([workouts, templates]) => {
      if (ignore) return
      if (!workouts.ok || !templates.ok) { setLoadError(workouts.error || templates.error); return }
      setOptions({ workouts: workouts.data, templates: templates.data.map(t => ({ id: t.TemplateNumber, name: t.Name })) })
    })
    return () => { ignore = true }
  }, [attempt])

  useEffect(() => {
    let ignore = false
    if (date) apiRequest(`/api/periods/${date}`).then(result => {
      if (ignore) return
      if (!result.ok) { setError(result.error); return }
      setPeriods(result.data)
    })
    return () => { ignore = true }
  }, [date])

  const activeTemplates = options?.templates ?? []
  const archived = (sessionData.templates ?? []).filter(t => !activeTemplates.some(a => a.id === t.id))
  const templateOptions = [...activeTemplates, ...archived.map(t => ({ ...t, archived: true, name: t.name + ' (archived)' }))]

  async function handleSave(event) {
    event.preventDefault()
    if (saving || !options) return
    if (!name.trim() || (!allDay && (!startTime || !endTime || startTime >= endTime))) {
      setError('Enter a session name and an end time after the start time.')
      return
    }
    setSaving(true)
    const result = await apiRequest(id ? `/api/session/${id}` : '/api/session', {
      method: id ? 'PUT' : 'POST',
      body: { name: name.trim(), date, color, startTime: allDay ? null : startTime, endTime: allDay ? null : endTime,
        periodNumber: selectedPeriod || null, ...(sessionData.completed ? {} : { workoutIds, templateNumbers }) },
    })
    if (result.ok) onSaved(date)
    else { setSaving(false); setError(result.error) }
  }

  async function deleteSession() {
    if (!window.confirm('Delete this workout session?')) return
    setSaving(true)
    const result = await apiRequest(`/api/session/${id}`, { method: 'DELETE' })
    if (result.ok) onSaved()
    else { setSaving(false); setError(result.error) }
  }

  async function markComplete() {
    setSaving(true)
    setError('')
    const result = await apiRequest(`/api/sessions/${id}/complete`, { method: 'POST' })
    if (result.ok) onSaved(date)
    else { setSaving(false); setError(result.error) }
  }

  return (
    <Modal centered show scrollable onHide={saving ? undefined : onClose} aria-labelledby="session-name" contentClassName="session-modal">
      <Modal.Header closeButton={!saving} className="border-0 pb-0">
        <div className="d-flex align-items-center gap-2">
          <Modal.Title id="session-name" className="fw-bold">{id ? 'Edit session' : 'Schedule session'}</Modal.Title>
          {sessionData.completed && <Badge bg="success">Completed</Badge>}
        </div>
      </Modal.Header>

      <Modal.Body className="pt-4">
        <Form onSubmit={handleSave}>
          <fieldset disabled={saving}>
            <Form.Group controlId="sessionName" className="mb-4">
              <Form.Label className="fw-semibold">Session name</Form.Label>
              <Form.Control className="custom-input" placeholder="Session name" name="sessionName" value={name} onChange={(e) => setName(e.target.value)} required />
            </Form.Group>

            <Form.Group controlId="session-date" className="mb-4">
              <Form.Label className="fw-semibold">Session date</Form.Label>
              <Form.Control className="custom-input" type="date" value={date} onChange={(e) => { setDate(e.target.value); setSelectedPeriod('') }} required />
            </Form.Group>

            <div className="mb-4">
              <div className="d-flex justify-content-between align-items-center mb-3">
                <Form.Label className="fw-semibold mb-0">Session time</Form.Label>
                <Form.Check type="switch" id="allDay" name="allDay" label="All day" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} />
              </div>

              <Row>
                <Col xs={6}>
                  <Form.Label className="text-muted small">Start time</Form.Label>
                  <Form.Control className="custom-input" disabled={allDay} type="time" name="startTime" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
                </Col>
                <Col xs={6}>
                  <Form.Label className="text-muted small">End time</Form.Label>
                  <Form.Control className="custom-input" disabled={allDay} type="time" name="endTime" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
                </Col>
              </Row>
              {allDay && <Form.Text className="text-muted">This session will last all day.</Form.Text>}
            </div>

            <Row className="mb-4">
              <Col xs={6}>
                <Form.Group>
                  <Form.Label className="fw-semibold">Session color</Form.Label>
                  <div className="d-flex align-items-center gap-2">
                    <Form.Control type="color" value={color} onChange={(e) => setColor(e.target.value)} className="color-picker" required />
                  </div>
                </Form.Group>
              </Col>

              <Col xs={6}>
                <Form.Group>
                  <Form.Label className="fw-semibold">Training period</Form.Label>
                  <Form.Select className="custom-input" value={selectedPeriod} onChange={(e) => setSelectedPeriod(e.target.value)}>
                    <option value="">None</option>
                    {periods.map((period) => (
                      <option key={period.PeriodNumber} value={period.PeriodNumber}>
                        {period.Name}
                      </option>
                    ))}
                  </Form.Select>
                </Form.Group>
              </Col>
            </Row>

            {options && <>
              <PlanChoices label="Saved workouts" options={options?.workouts ?? []} selected={workoutIds} onChange={setWorkoutIds} readOnly={sessionData.completed} emptyMessage="Create a workout on the Workout tab to add it here." />
              <PlanChoices label="Templates" options={templateOptions} selected={templateNumbers} onChange={setTemplateNumbers} readOnly={sessionData.completed} emptyMessage="No templates available." />
            </>}
            {!options && !loadError && <p role="status">Loading session choices...</p>}
            {loadError && <div role="alert">{loadError} <Button size="sm" onClick={() => setAttempt(attempt + 1)}>Retry</Button></div>}
          </fieldset>
          {error && <div className="alert alert-danger py-2 small mb-3">{error}</div>}

          <Modal.Footer className="border-0 px-0 pb-0">
            {id && <Button disabled={saving} variant="outline-danger" onClick={deleteSession} className="me-auto">Delete</Button>}
            {id && !sessionData.completed && (
              <Button disabled={saving} variant="outline-success" onClick={markComplete}>Mark complete</Button>
            )}
            <Button disabled={saving} variant="light" onClick={onClose}>Cancel</Button>
            <Button variant="dark" type="submit" disabled={saving || !options} className="px-4">{saving ? 'Saving...' : 'Save changes'}</Button>
          </Modal.Footer>
        </Form>
      </Modal.Body>
    </Modal>
  )
}
