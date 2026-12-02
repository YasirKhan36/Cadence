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
  const [selectedDates, setSelectedDates] = useState({start: undefined, end: undefined})
  const [selectedSession, setSelectedSession] = useState({sessionId: undefined, sessionName: "", sessionDate: "", isAllDay: false, startTime: "", endTime: ""})
  const [showSessionEditor, setShowSessionEditor] = useState(false)

  const saveSessionData = ({sessionName, sessionDate, startTime, endTime, color, allDay}) => {
    setEvents((prev) => [...prev, {title: "sessionName", start: new Date(sessionDate.getFullYear(), sessionDate.getMonth(), sessionDate.getDay(), sessionDate.getHours(), sessionDate.getMinutes()), end: endTime, color: color, allDay: allDay}])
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
  const [date, setDate] = useState(sessionData.sessionDate)
  const [startTime, setStartTime] = useState(sessionData.startTime)
  const [endTime, setEndTime] = useState(sessionData.endTime)
  const [color, setColor] = useState(sessionData.color)
  const [validated, setValidated] = useState(false)

  const validate = () => {
    if (!allDay && startTime != null && endTime != null)
    {
      const [startHours, startMinutes, startSeconds = 0] = startTime.split(':').map(Number);
      const [endHours, endMinutes, endSeconds = 0] = startTime.split(':').map(Number);
      setValidated((startHours < endHours || ((startHours == endHours) && startMinutes < endMinutes)))
      return
    }
    if (allDay)
    {
      setValidated(true)
      return
    }
    setValidated(false)
  }

  if(!isOpen) return null
  const handleSave = (event)=> {
    event.preventDefault()
    if (!validated)
      return;
    
    onSave({sessionName: name, sessionDate: date, startTime: startTime, endTime: endTime, color: color, allDay: allDay})
    }
  return (
    <Modal centered show={isOpen} onHide={onClose} aria-labelledby="session-name">
        <ModalBody>
          <Form>
              <Form.Label>Session name</Form.Label>
              <Form.Control placeholder="New session" name="sessionName" required onChange={(e) => setName(e.target.value)}/>
              <Form.Label>Date</Form.Label>
              <Form.Control type="date" defaultValue={date} required onChange={(e) => setDate(e.target.value)}/>
              <Row>
                <Col className="d-flex flex-column align-items-center justify-content-center">
                  <Form.Check type="switch" defaultValue={allDay} name="allDay" label="All day" onChange={(e) => {
                    setAllDay(e.target.checked)
                    validate()}}/>
                </Col>
                <Col>
                <Form.Label>Start time</Form.Label>
                <Form.Control disabled={allDay} type="time" name="startTime" value={startTime} onChange={(e) => {
                  setStartTime(e.target.value)
                  validate()}}/>
                </Col>
                <Col>
                  <Form.Label>End time</Form.Label>
                  <Form.Control disabled={allDay} type="time" name="endTime" value={endTime} onChange={(e) => {
                    setEndTime(e.target.value)
                    validate}}/>
                </Col>
              </Row>
              <Form.Label>Color</Form.Label>
              <Form.Control type="color" defaultValue={"#2900be"} required onChange={(e) => setColor(e.target.value)}/>
              <Modal.Footer>
                <Button variant="outline-secondary" onClick={onClose}>Cancel</Button>
                <Button variant="dark" type="submit" onClick={handleSave}>Save</Button>
              </Modal.Footer>
          </Form>
        </ModalBody>
      </Modal>
  )
}
