import React, { useCallback, useEffect } from 'react'
import { useState } from "react"
import { Calendar } from "@super-calendar/dom"
import { addMonths } from 'date-fns'
import Button from 'react-bootstrap/Button'
import Form from 'react-bootstrap/Form';
import Modal from 'react-bootstrap/Modal'
import { Col, Row } from 'react-bootstrap'
import SessionEditor from '../components/SessionEditor.jsx'
import { apiRequest } from '../api.js'
import calendarIcon from '../assets/icons/calendar.svg'

function textColorFor(hex) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex ?? '')
  if (!m) return '#fff'
  const n = parseInt(m[1], 16)
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255
  return lum > 0.65 ? '#111' : '#fff'
}

function renderMonthEvent({ event }) {
  const bg = event.color || '#3B82F6'
  return (
    <span
      style={{
        display: 'block',
        width: '100%',
        height: '100%',
        padding: '0 6px',
        borderRadius: 4,
        backgroundColor: bg,
        color: textColorFor(bg),
        fontSize: 11,
        fontWeight: 600,
        lineHeight: '18px',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
        opacity: event.isSession ? 1 : 0.85,
      }}
    >
      {event.isCompleted ? `✓ ${event.title}` : event.title}
    </span>
  )
}

export default function CalendarPage() 
{

  const [date, setDate] = useState(new Date())
  const [events, setEvents] = useState([])
  const [selectedSession, setSelectedSession] = useState({sessionId: null, date: null})
  const [selectedPeriod, setSelectedPeriod] = useState({PeriodId: null, start: null, end: null})
  const [showSessionEditor, setShowSessionEditor] = useState(false)
  const [showPeriodEditor, setShowPeriodEditor] = useState(false)

  const [calendarError, setCalendarError] = useState('')
  const requestNumber = React.useRef(0)

  // Called at start and when updates are made using the calendar
  const refreshEvents = useCallback(async () => 
  {
    const request = ++requestNumber.current
    const start = new Date(date.getFullYear(), date.getMonth(), 1 - 7)
    const end = new Date(date.getFullYear(), date.getMonth() + 1, 8)
    const from = start.toLocaleDateString('en-CA')
    const to = end.toLocaleDateString('en-CA')

    // Include the adjacent days shown in the month grid.
    const [sessionResult, periodResult] = await Promise.all([
      apiRequest(`/api/sessions?from=${from}&to=${to}`),
      apiRequest(`/api/periods?from=${from}&to=${to}`)
    ])
    if (request !== requestNumber.current) return
    if (!sessionResult.ok || !periodResult.ok) {
      setCalendarError(sessionResult.error || periodResult.error)
      return
    }
    setCalendarError('')
    const sessions = sessionResult.data
    const periods = periodResult.data

    const formattedSessions = sessions.map(row => ({
      id: `session-${row.SessionNumber}`,
      number: row.SessionNumber,
      title: row.Name,
      start: new Date(`${row.Date}T${row.Start_Time ?? '00:00:00'}`),
      end: new Date(`${row.Date}T${row.End_Time ?? '23:59:00'}`),
      color: row.Calendar_Color,
      periodNumber: row.PeriodNumber,
      isCompleted: Boolean(row.Is_Completed),
      isSession: true
    }));

    const formattedPeriods = periods.map(row => {
      const endDate = new Date(`${row.EndDate}T00:00:00`);
      endDate.setDate(endDate.getDate() + 1);

      return {
        id: `period-${row.PeriodNumber}`,
        number: row.PeriodNumber,
        title: row.Name,
        start: new Date(`${row.StartDate}T00:00:00`),
        end: endDate,
        color: row.Calendar_Color,
        isSession: false
      };
    });

    setEvents([...formattedSessions, ...formattedPeriods]);

  }, [date]);

  useEffect(() => {
    refreshEvents()
    return () => { requestNumber.current++ }
  }, [refreshEvents])
  
  return (
    <section aria-labelledby="calendar-heading">
      <h1 id="calendar-heading">
        <img src={calendarIcon} alt="" width="20" height="20" /> Calendar
      </h1>
      {calendarError && <div role="alert" className="alert alert-danger d-flex justify-content-between align-items-center gap-2 py-2">
        <span>{calendarError}</span>
        <Button size="sm" variant="outline-danger" onClick={() => setCalendarError('')}>Dismiss</Button>
      </div>}
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
        <div className="d-flex gap-2">
          <Button size="sm" variant="outline-dark" onClick={() => {
            setSelectedSession({ date: date.toLocaleDateString('en-CA') })
            setShowSessionEditor(true)
          }}>Schedule session</Button>
          <Button size="sm" variant="outline-dark" onClick={() => {
            const day = date.toLocaleDateString('en-CA')
            setSelectedPeriod({ startDate: day, endDate: day })
            setShowPeriodEditor(true)
          }}>Create period</Button>
        </div>
        <div className="btn-group btn-group-sm" role="group" aria-label="Month navigation">
          <Button variant="outline-secondary" aria-label="Previous month" onClick={() => setDate(d => addMonths(d, -1))}>‹</Button>
          <Button variant="outline-secondary" onClick={() => setDate(new Date())}>Today</Button>
          <Button variant="outline-secondary" aria-label="Next month" onClick={() => setDate(d => addMonths(d, 1))}>›</Button>
        </div>
      </div>
      <Calendar
      mode="month"
      date={date}
      onChangeDate={setDate}
      events={events}
      renderMonthEvent={renderMonthEvent}
      weekStartsOn={1}
      height={520}
      onPressEvent={async event => {
        const result = await apiRequest(`/api/${event.isSession ? 'session' : 'period'}/${event.number}`)
        if (!result.ok) { setCalendarError(result.error); return }
        const data = result.data
        if (event.isSession) {
          setSelectedSession({
            id: data.SessionNumber, sessionName: data.Name, date: data.Date, color: data.Calendar_Color,
            startTime: data.Start_Time, endTime: data.End_Time, periodNumber: data.PeriodNumber,
            isAllDay: data.Start_Time == null || (data.Start_Time === '00:00:00' && data.End_Time === '23:59:00'),
            completed: Boolean(data.Is_Completed), workoutIds: data.workoutIds, templates: data.templates
          })
          setShowSessionEditor(true)
          setShowPeriodEditor(false)
        } else {
          setSelectedPeriod({ id: data.PeriodNumber, name: data.Name, startDate: data.StartDate, endDate: data.EndDate,
            color: data.Calendar_Color, parentNumber: data.ParentPeriodNumber })
          setShowPeriodEditor(true)
          setShowSessionEditor(false)
        }
      }}
      onCreateEvent={(start, end) => {
        const inclusiveEnd = new Date(end)
        inclusiveEnd.setDate(inclusiveEnd.getDate() - 1)
        setSelectedPeriod({startDate: start.toLocaleDateString('en-CA'), endDate: inclusiveEnd.toLocaleDateString('en-CA')})
        setShowPeriodEditor(true)
      }}
      onPressDay={(day) => {
        setSelectedSession({sessionId: null, date: day.toLocaleDateString('en-CA')})
        setShowSessionEditor(true)
      }}
      onDragEvent={async (event, start) => {
        const movedDate = start.toLocaleDateString('en-CA')
        if (event.id != null && event.isSession) {
          const result = await apiRequest(`/api/session/${event.number}/setDate`, {
            method: 'PUT',
            body: { date: movedDate },
          })
          if (!result.ok) {
            setCalendarError(result.error)
          } else {
            setCalendarError('')
          }
          refreshEvents()
        }
      }}
      
      />
      {showSessionEditor && <SessionEditor sessionData={selectedSession} onClose={() => setShowSessionEditor(false)}
        onSaved={savedDate => {
          setShowSessionEditor(false)
          if (savedDate && savedDate.slice(0, 7) !== date.toLocaleDateString('en-CA').slice(0, 7)) {
            setDate(new Date(savedDate + 'T12:00:00'))
          } else {
            refreshEvents()
          }
        }} />}
      {showPeriodEditor && <ModalPeriodEditor refreshEvents={refreshEvents} onClose={() => setShowPeriodEditor(false)} periodData={selectedPeriod} />}
    </section>

  );

}

function ModalPeriodEditor({refreshEvents, onClose, periodData}) {

    const id = periodData.id
    const [name, setName] = useState(periodData.name ?? "")
    const [parentPeriod, setParentPeriod] = useState(periodData.parentNumber ?? null);
    const [startDate, setStartDate] = useState(periodData.startDate ?? "")
    const [endDate, setEndDate] = useState(periodData.endDate ?? "")
    const [color, setColor] = useState(periodData.color ?? "#2900be")
    const [error, setError] = useState("")

    const [parents, setParents] = useState(null)
    const [attempt, setAttempt] = useState(0)
    const [busy, setBusy] = useState(false)
    useEffect(() => {
      let ignore = false
      apiRequest(id ? `/api/period-parents?exclude=${id}` : '/api/period-parents').then(result => {
        if (ignore) return
        if (result.ok) setParents(result.data)
        else setError(result.error)
      })
      return () => { ignore = true }
    }, [id, attempt])

    const handleSave = async (event) => {
      event.preventDefault()

      // Validate name
      if(name == "")
      {
        setError("Please choose a valid name")
        return
      }
      let start = new Date(`${startDate}T00:00`)
      let end = new Date(`${endDate}T00:00`)
      // Validate date range
      if (start > end)
      {
        setError("Please choose a valid date range")
        return
      }

      if (busy || !parents) return
      setBusy(true)
      const result = await apiRequest(id ? `/api/period/${id}` : '/api/period', {
        method: id ? 'PUT' : 'POST', body: { startDate, endDate, color, parentNumber: parentPeriod, name }
      })
      if (!result.ok) { setError(result.error); setBusy(false); return }
      refreshEvents()
      onClose()
    }

    const deletePeriod = async () => {
      if (!window.confirm('Delete this training period? Linked sessions and child periods will be kept.')) return
      setBusy(true)
      const result = await apiRequest(`/api/period/${id}`, { method: 'DELETE' })
      if (!result.ok) {
        setError(result.error)
        setBusy(false)
        return
      }
      onClose()
      refreshEvents()
    }

    return (
      <Modal centered show onHide={busy ? undefined : onClose} aria-labelledby="period-name" contentClassName="period-modal">
        <Modal.Header closeButton className="border-0 pb-0">
          <div>
            <Modal.Title id="period-name" className="fw-bold">{id ? 'Edit period' : 'Create period'}</Modal.Title>
            <div className="text-muted small mt-1">Manage your training period details</div>
          </div>
        </Modal.Header>

        <Modal.Body className="pt-4">
          <Form onSubmit={handleSave}>
            <Form.Group className="mb-4">
              <Form.Label className="fw-semibold">Period name</Form.Label>
              <Form.Control className="custom-input" placeholder="Period name" name="periodName" value={name} onChange={(e) => setName(e.target.value)} required />
            </Form.Group>

            <div className="mb-4">
              <Form.Label className="fw-semibold">Duration</Form.Label>
              <Row>
                <Col xs={6}>
                  <Form.Label className="text-muted small">Start date</Form.Label>
                  <Form.Control type="date" className="custom-input" value={startDate} onChange={(e) => setStartDate(e.target.value)} required />
                </Col>
                <Col xs={6}>
                  <Form.Label className="text-muted small">End date</Form.Label>
                  <Form.Control type="date" className="custom-input" value={endDate} onChange={(e) => setEndDate(e.target.value)} required />
                </Col>
              </Row>
            </div>

            <Form.Group className="mb-4">
              <Form.Label className="fw-semibold">Parent period</Form.Label>
              <Form.Select aria-label="Parent period" className="custom-input" disabled={!parents} value={parentPeriod ?? ''} onChange={e => setParentPeriod(e.target.value ? Number(e.target.value) : null)}>
                <option value="">No parent period</option>
                {parents?.map(p => <option key={p.PeriodNumber} value={p.PeriodNumber} disabled={p.StartDate > startDate || p.EndDate < endDate}>{p.Name}</option>)}
              </Form.Select>
              <Form.Text className="text-muted">A parent period must include the full date range.</Form.Text>
            </Form.Group>

            <Form.Group className="mb-4">
              <Form.Label className="fw-semibold d-block">Period color</Form.Label>
              <div className="d-flex align-items-center gap-3">
                <Form.Control type="color" value={color} onChange={(e) => setColor(e.target.value)} className="color-picker" title="Choose period color" />
              </div>
            </Form.Group>

            {error && <div role="alert" className="alert alert-danger py-2 small mb-3">{error} {!parents && <Button onClick={() => { setError(''); setAttempt(attempt + 1) }}>Retry</Button>}</div>}

            <Modal.Footer className="border-0 px-0 pb-0">
              {id && <Button variant="outline-danger" disabled={busy} onClick={deletePeriod} className="me-auto">Delete</Button>}
              <Button variant="light" onClick={onClose}>Cancel</Button>
              <Button variant="dark" type="submit" disabled={busy || !parents} className="px-4">Save changes</Button>
            </Modal.Footer>
          </Form>
        </Modal.Body>
      </Modal>
    )
}

