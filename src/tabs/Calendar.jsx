import React, { useCallback, useEffect } from 'react'
import { useState } from "react"
import { Calendar} from "@super-calendar/dom"
import Button from 'react-bootstrap/Button'
import Form from 'react-bootstrap/Form';
import Modal from 'react-bootstrap/Modal'
import { Col, ModalBody, Row } from 'react-bootstrap'

export default function CalendarPage() 
{

  const [date, setDate] = useState(new Date())
  const [events, setEvents] = useState(null)
  const [selectedDates, setSelectedDates] = useState({start: undefined, end: undefined})
  const [selectedSession, setSelectedSession] = useState({sessionId: null, date: null})
  const [showSessionEditor, setShowSessionEditor] = useState(false)

  // Called at start and when updates are made using the calendar
  const refreshEvents = useCallback(async () => {
    let start = new Date()
    let end = new Date()
    start.setDate(date.getDate() - 32)
    end.setDate(date.getDate() + 32)
    fetch(`/api/sessions?from=${start.toISOString().split('T')[0]}&to=${end.toISOString().split('T')[0]}`).then(response => response.ok ? response.json() : null).then(result => {
      const formatted = result.map(row => ({
        id: row.SessionNumber,
        title: row.Name,
        start: new Date(`${row.Date}T${row.Start_Time}`),
        end: new Date(`${row.Date}T${row.End_Time}`),
        color: row.Calendar_Color
      }));
        setEvents(formatted);
    });
  }, []);

  useEffect(() => {
    refreshEvents()
  }, [])
  
  const saveSessionData = async ({sessionNumber, sessionName, sessionDate, startTime, endTime, color}) => {
    if (sessionNumber == null)
    {
      console.log({name: sessionName, date: sessionDate, startTime: startTime, endTime: endTime, color: color, periodNumber: null})
      const response = await fetch(`/api/session`, {
          method: "POST",
          headers: {"Content-Type": "application/json"},
          body: JSON.stringify({name: sessionName, date: sessionDate, startTime: startTime, endTime: endTime, color: color, periodNumber: null})
        });

      if (!response.ok) {
        throw new Error(`HTTP error! Status: ${response.status}`);
      }
    }
    else
    {
      console.log({name: sessionName, date: sessionDate, startTime: startTime, endTime: endTime, color: color, periodNumber: null})
      const response = await fetch(`/api/session/${sessionNumber}`, {
          method: "PUT",
          headers: {"Content-Type": "application/json"},
          body: JSON.stringify({name: sessionName, date: sessionDate, startTime: startTime, endTime: endTime, color: color, periodNumber: null})
        });

      if (!response.ok) {
        console.log(response.json())
        throw new Error(`HTTP error! Status: ${response.status}`);
      }
    }
    refreshEvents()
  }
  return (
    <>
      <Calendar
      mode="month"
      date={date}
      events={events}
      weekStartsOn={1}
      height={520}
      onPressEvent={(event) => {
        setSelectedSession(async () => {
          if (event.id != null)
          {
            const response = await fetch(`/api/session/${event.id}`, {
              method: "GET",
              headers: {"Content-Type": "application/json"}
            });
            if (!response.ok) {
              throw new Error(`HTTP error! Status: ${response.status}`);
            }
            const data = await response.json()
            setSelectedSession({
              id: data.SessionNumber,
              sessionName: data.Name,
              date: data.Date,
              startTime: data.Start_Time,
              endTime: data.End_Time,
              color: data.Calendar_Color,
              isAllDay: data.Start_Time == "00:00" && data.End_Time == "23:59"
            })
            setShowSessionEditor(true)
          }
        })

      }}
      onCreateEvent={(start, end) => {

      }}
      onPressDay={(day) => {
        setSelectedSession({sessionId: null, date: day.toLocaleDateString('en-CA')})
        console.log(selectedSession)
        setShowSessionEditor(true)
        console.log(day)
      }}
      
      />
      <ModalSessionEditor isOpen={showSessionEditor} onClose={() => {setShowSessionEditor(false)}} onSave={saveSessionData} sessionData={selectedSession}/>
    </>

  );
}


function ModalSessionEditor({isOpen, onClose, onSave, sessionData})
{

  if(!isOpen) return null

  console.log(sessionData.date)
  const [id, setId] = useState(sessionData.id)
  const [name, setName] = useState(sessionData.sessionName ?? "")
  const [allDay, setAllDay] = useState(sessionData.isAllDay ?? false)
  const [date, setDate] = useState(sessionData.date ?? "")
  const [startTime, setStartTime] = useState(sessionData.startTime ?? "00:00")
  const [endTime, setEndTime] = useState(sessionData.endTime ?? "00:00")
  const [color, setColor] = useState(sessionData.color ?? "#2900be")
  const [validated, setValidated] = useState(false)

  const handleSave = (event) => {
    event.preventDefault()

    if(name == "")
    {
      console.log(name)
      return
    }
    if (!allDay && (startTime != null && endTime != null))
    {
      const [startHours, startMinutes] = startTime.split(':').map(Number);
      const [endHours, endMinutes] = endTime.split(':').map(Number);

      if ((startHours < endHours || ((startHours == endHours) && startMinutes < endMinutes)))
      {
        console.log({sessionNumber: id, sessionName: name, sessionDate: date, startTime: startTime, endTime: endTime, color: color})
        onSave({sessionNumber: id, sessionName: name, sessionDate: date, startTime: startTime, endTime: endTime, color: color})
        onClose()
      }
        
    }
    else if (allDay)
    {
      console.log({sessionNumber: id, sessionName: name, sessionDate: date, startTime: "00:00", endTime: "23:59", color: color})
      onSave({sessionNumber: id, sessionName: name, sessionDate: date, startTime: "00:00", endTime: "23:59", color: color})
      onClose()
    }
  }
  return (
    <Modal centered show={isOpen} onHide={onClose} aria-labelledby="session-name">
        <ModalBody>
          <Form>
              <Form.Label>Session name</Form.Label>
              <Form.Control placeholder="New session" name="sessionName" value={name} onChange={(e) => setName(e.target.value)}/>
              <Form.Label>Date</Form.Label>
              <Form.Control type="date" defaultValue={date} required onChange={(e) => {
                setDate(e.target.value)
              }}/>
              <Row>
                <Col className="d-flex flex-column align-items-center justify-content-center">
                  <Form.Check type="switch" defaultValue={allDay} name="allDay" label="All day" onChange={(e) => setAllDay(e.target.checked)}/>
                </Col>
                <Col>
                <Form.Label>Start time</Form.Label>
                <Form.Control disabled={allDay} type="time" name="startTime" value={startTime} onChange={(e) => setStartTime(e.target.value)}/>
                </Col>
                <Col>
                  <Form.Label>End time</Form.Label>
                  <Form.Control disabled={allDay} type="time" name="endTime" value={endTime} onChange={(e) => setEndTime(e.target.value)}/>
                </Col>
              </Row>
              <Form.Label>Color</Form.Label>
              <Form.Control type="color" value={color} onChange={(e) => setColor(e.target.value)}/>
              <Modal.Footer>
                <Button variant="outline-secondary" onClick={onClose}>Cancel</Button>
                <Button variant="dark" type="submit" onClick={handleSave}>Save</Button>
              </Modal.Footer>
          </Form>
        </ModalBody>
      </Modal>
  )
}
