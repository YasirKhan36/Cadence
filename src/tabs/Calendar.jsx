import React from 'react'
import { useState } from "react"
import { Calendar} from "@super-calendar/dom"
import Button from 'react-bootstrap/Button'
import Form from 'react-bootstrap/Form';
import Modal from 'react-bootstrap/Modal'
import { Col, ModalBody, Row } from 'react-bootstrap'

export default function CalendarPage() 
{
  const [date, setDate] = useState(new Date(2026, 5, 23))
  const [events, setEvents] = useState([
    {
      id: 1,
      title: "Standup",
      start: new Date(2026, 10, 23, 9, 0),
      end: new Date(2026, 10, 23, 9, 30)
    },
  ])
  const [selectedDates, setSelectedDates] = useState({start: null, end: null})
  const [selectedSession, setSelectedSession] = useState({sessionId: null, sessionName: null, sessionDate: null, isAllDay: null, startTime: null, endTime: null})
  const [showSessionEditor, setShowSessionEditor] = useState(false)

  const saveSessionData = ({sessionId, sessionName, sessionDate, isAllDay, startTime, endTime}) => {
    setEvents((prev) => [...prev, {id: sessionId, title: "New event", start, end }])
  }
  return (
    <>
      <Calendar
      mode="month"
      date={new Date()}
      events={events}
      weekStartsOn={1}
      height={520}
      onPressEvent={(event) => console.log(event.title)}
      onCreateEvent={(start, end) => {
        }
      }
      onPressDay={(day) => {
        setSelectedDates({start: day, end: day})
        setShowSessionEditor(true)
        console.log(day)
      }}
      
      />
      <ModalSessionEditor isOpen={showSessionEditor} onClose={() => setShowSessionEditor(false)} onSave={saveSessionData} sessionData={selectedSession}/>
    </>

  );
}

function ModalSessionEditor({isOpen, onClose, onSave, sessionData})
{
  const [name, setName] = useState(sessionData.sessionName)
  const [allDay, setAllDay] = useState(sessionData.isAllDay)

  if(!isOpen) return null
  const handleSave = (event)=>{
    event.preventDefault()
    onSave()
    setName("")
  }
  return (
    <Modal centered show={isOpen} onHide={onClose} aria-labelledby="session-name">
        <ModalBody>
          <Form>
              <Form.Label>Session name</Form.Label>
              <Form.Control placeholder="New session" name="sessionName" required/>
              <Form.Label>Date</Form.Label>
              <Form.Control type="date"/>
              <Row>
                <Col className="d-flex flex-column align-items-center justify-content-center">
                  <Form.Check type="switch" defaultValue={allDay} onChange={(e) => setAllDay(e.target.checked)}name="allDay" label="All day"/>
                </Col>
                <Col>
                <Form.Label>Start time</Form.Label>
                <Form.Control disabled={allDay} type="time" name="startTime"/>
                </Col>
                <Col>
                  <Form.Label>End time</Form.Label>
                  <Form.Control disabled={allDay} type="time" name="endTime"/>
                </Col>
              </Row>
              <Form.Label>Color</Form.Label>
              <Form.Control type="color"/>
              <Modal.Footer>
                <Button variant="outline-secondary" onClick={onClose}>Cancel</Button>
                <Button variant="dark" type="submit" onClick={handleSave}>Save</Button>
              </Modal.Footer>
          </Form>
        </ModalBody>
      </Modal>
  )
}
