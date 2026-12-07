import React, { useCallback, useEffect } from 'react'
import { useState } from "react"
import { Calendar} from "@super-calendar/dom"
import Button from 'react-bootstrap/Button'
import Form from 'react-bootstrap/Form';
import Modal from 'react-bootstrap/Modal'
import { Col, ModalBody, Row } from 'react-bootstrap'
import { resume } from 'react-dom/server';

export default function CalendarPage() 
{

  const [date, setDate] = useState(new Date())
  const [events, setEvents] = useState([])
  const [selectedSession, setSelectedSession] = useState({sessionId: null, date: null})
  const [selectedPeriod, setSelectedPeriod] = useState({PeriodId: null, start: null, end: null})
  const [showSessionEditor, setShowSessionEditor] = useState(false)
  const [showPeriodEditor, setShowPeriodEditor] = useState(false)

  // Called at start and when updates are made using the calendar
  const refreshEvents = useCallback(async () => 
  {
    console.log("Refreshed");

    let start = new Date();
    let end = new Date();

    start.setDate(date.getDate() - 32);
    end.setDate(date.getDate() + 32);

    const from = start.toISOString().split('T')[0];
    const to = end.toISOString().split('T')[0];

    // Fetch both datasets simultaneously
    const [sessionsResponse, periodsResponse] = await Promise.all([
      fetch(`/api/sessions?from=${from}&to=${to}`),
      fetch(`/api/periods?from=${from}&to=${to}`)
    ]);

    const sessions = sessionsResponse.ok ? await sessionsResponse.json() : [];
    const periods = periodsResponse.ok ? await periodsResponse.json() : [];

    const formattedSessions = sessions.map(row => ({
      id: row.SessionNumber,
      title: row.Name,
      start: new Date(`${row.Date}T${row.Start_Time}`),
      end: new Date(`${row.Date}T${row.End_Time}`),
      color: row.Calendar_Color,
      isSession: true
    }));

    const formattedPeriods = periods.map(row => ({
      id: row.PeriodNumber,
      title: row.Name,
      start: new Date(row.StartDate),
      end: new Date(row.EndDate),
      color: row.Calendar_Color,
      isSession: false
    }));

    setEvents([...formattedSessions, ...formattedPeriods]);

  }, [date]);

  useEffect(() => {
    refreshEvents()
  }, [])
  
  const saveSessionData = async ({sessionNumber, sessionName, sessionDate, startTime, endTime, color}) => {

    if (sessionNumber == null)
    {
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
        if (event.id != null)
        {
          if (event.isSession)
          {
            setSelectedSession(async () => {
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
              setShowPeriodEditor(false)
            })
          }
          else
          {
            setSelectedPeriod(async () => {
              const response = await fetch(`/api/period/${event.id}`, {
                method: "GET",
                headers: {"Content-Type": "application/json"}
              });
              if (!response.ok) {
                throw new Error(`HTTP error! Status: ${response.status}`);
              }
              const data = await response.json()
              setSelectedPeriod({
                id: data.PeriodNumber,
                name: data.Name,
                startDate: data.StartDate,
                endDate: data.EndDate,
                color: data.Calendar_Color,
                parentNumber: data.ParentPeriodNumber
              })
              setShowPeriodEditor(true)
              setShowSessionEditor(false)
            })
          }
        }
      }}
      onCreateEvent={(start, end) => {
        setSelectedPeriod({start: start.toISOString().split('T')[0], end: end.toISOString().split('T')[0]})
        setShowPeriodEditor(true)
      }}
      onPressDay={(day) => {
        setSelectedSession({sessionId: null, date: day.toISOString().split('T')[0]})
        setShowSessionEditor(true)
      }}
      onDragEvent={async (event, start, end) => {
        if (event.id != null)
        {
          const response = await fetch(`/api/session/${event.id}/setDate`, {
            method: "PUT",
            headers: {"Content-Type": "application/json"},
            body: JSON.stringify({date: end.toISOString().split('T')[0]})
          });

          if (!response.ok) {
            console.log(response.json())
            throw new Error(`HTTP error! Status: ${response.status}`);
          }
          refreshEvents()
        }
      }}
      
      />
      <ModalSessionEditor isOpen={showSessionEditor} onClose={() => {setShowSessionEditor(false)}} onSave={saveSessionData} sessionData={selectedSession}/>
      <ModalPeriodEditor isOpen={showPeriodEditor} onClose={() => {setShowPeriodEditor(false)}} periodData={selectedPeriod}/>
    </>

  );

  function ModalSessionEditor({isOpen, onClose, onSave, sessionData})
  {

    if(!isOpen) return null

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
          onSave({sessionNumber: id, sessionName: name, sessionDate: date, startTime: startTime, endTime: endTime, color: color})
          onClose()
        }
          
      }
      else if (allDay)
      {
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

  function ModalPeriodEditor({isOpen, onClose, periodData})
  {

    if(!isOpen) return null

    const [id, setId] = useState(periodData.id)
    const [name, setName] = useState(periodData.name ?? "")
    const [parentPeriod, setParentPeriod] = useState(null);
    const [startDate, setStartDate] = useState(periodData.startDate ?? "")
    const [endDate, setEndDate] = useState(periodData.endDate ?? "")
    const [color, setColor] = useState(periodData.color ?? "#2900be")

    const handleSave = async (event) => {
      event.preventDefault()

      if(name == "")
      {
        return
      }
      if (startDate != null && endDate != null && (Date(startDate) < Date(endDate)))
      {
        const response = await fetch(`/api/session`, {
          method: "POST",
          headers: {"Content-Type": "application/json"},
          body: JSON.stringify({startDate: startDate, endDate: endDate, color: color, parentNumber: parentPeriod, name: name})
        });

        if (!response.ok) {
          console.log(`HTTP error! Status: ${response.status}`);
          return
        }
        refreshEvents()
        onClose()
      }
    }
    return (
      <Modal centered show={isOpen} onHide={onClose} aria-labelledby="period-name">
          <ModalBody>
            <Form>
                <Form.Label>Period name</Form.Label>
                <Form.Control placeholder="New period" name="periodName" value={name} onChange={(e) => setName(e.target.value)}/>
                <Row>
                  <Col>
                    <Form.Label>Start Date</Form.Label>
                  </Col>
                  <Col>
                    <Form.Label>End Date</Form.Label>
                  </Col>
                </Row>
                <Row>
                  <Col>
                    <Form.Control type="date" value={startDate} onChange={(e) => {
                      setStartDate(e.target.value)
                    }}/>
                  </Col>
                  <Col>
                    <Form.Control type="date" value={endDate} onChange={(e) => {
                      setEndDate(e.target.value)
                    }}/>
                  </Col>
                </Row>
                <Form.Label>Parent period</Form.Label>
                <Form.Select>

                </Form.Select>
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
}

