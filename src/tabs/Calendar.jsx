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
    //console.log("Refreshed");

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
      periodNumber: row.PeriodNumber,
      isSession: true
    }));

    const formattedPeriods = periods.map(row => {
      const endDate = new Date(`${row.EndDate}T00:00:00`);
      endDate.setDate(endDate.getDate() + 1);

      return {
        id: row.PeriodNumber,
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
  }, [])
  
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
                periodNumber: data.PeriodNumber,
                isAllDay: data.Start_Time == "00:00" && data.End_Time == "23:59"
              })
              console.log(data.PeriodNumber)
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
        const inclusiveEnd = new Date(end)
        inclusiveEnd.setDate(inclusiveEnd.getDate() - 1)
        setSelectedPeriod({startDate: start.toLocaleDateString('en-CA'), endDate: inclusiveEnd.toLocaleDateString('en-CA')})
        setShowPeriodEditor(true)
      }}
      onPressDay={(day) => {
        setSelectedSession({sessionId: null, date: day.toLocaleDateString('en-CA')})
        setShowSessionEditor(true)
      }}
      onDragEvent={async (event, start, end) => {
        if (event.id != null && event.isSession)
        {
          // Check if new date is outside the training period
          console.log(event.periodNumber)
          if (event.periodNumber != null && event.periodNumber != "")
          {
            const response = await fetch(`/api/period/${event.periodNumber}`, {
              method: "GET",
              headers: {"Content-Type": "application/json"},
            });
            if (!response.ok) {
              console.log(response.json())
              throw new Error(`HTTP error! Status: ${response.status}`);
            }
            const data = await response.json()
            const startDate = new Date(`${data.StartDate}T00:00:00`)
            const endDate = new Date(`${data.EndDate}T00:00:00`)
            if (startDate > end || endDate < end)
            {
              return
            }
          }

          const response = await fetch(`/api/session/${event.id}/setDate`, {
            method: "PUT",
            headers: {"Content-Type": "application/json"},
            body: JSON.stringify({date: end.toLocaleDateString('en-CA')})
          });

          if (!response.ok) {
            console.log(response.json())
            throw new Error(`HTTP error! Status: ${response.status}`);
          }
          refreshEvents()
        }
      }}
      
      />
      <ModalSessionEditor isOpen={showSessionEditor} onClose={() => {setShowSessionEditor(false)}} sessionData={selectedSession}/>
      <ModalPeriodEditor isOpen={showPeriodEditor} onClose={() => {setShowPeriodEditor(false)}} periodData={selectedPeriod}/>
    </>

  );

  function ModalSessionEditor({isOpen, onClose, sessionData})
  {
    if(!isOpen) return null

    const [id, setId] = useState(sessionData.id)
    const [name, setName] = useState(sessionData.sessionName ?? "")
    const [allDay, setAllDay] = useState(sessionData.isAllDay ?? false)
    const [date, setDate] = useState(sessionData.date ?? "")
    const [startTime, setStartTime] = useState(sessionData.startTime ?? "00:00")
    const [endTime, setEndTime] = useState(sessionData.endTime ?? "00:00")
    const [color, setColor] = useState(sessionData.color ?? "#2900be")
    const [error, setError] = useState("")
    const [periods, setPeriods] = useState([])
    const [selectedPeriod, setSelectedPeriod] = useState(sessionData.periodNumber ?? "")

    useEffect(() => {
      let isMounted = true

      async function loadData() {
        try {
          const response = await fetch(`/api/periods/${date}`, {
            method: "GET",
            headers: {"Content-Type": "application/json"},
          });
          if (!response.ok) {
            throw new Error(`HTTP error! Status: ${response.status}`);
          }
          const data = await response.json()
          if (isMounted) 
            setPeriods(data)
        } catch (error) {
          if (isMounted) 
            setError(error.message)
        }
      }

      loadData()
      return () => { isMounted = false; }
    }, [date])

    const handleSave = async (event) => {
      event.preventDefault()

      const [startHours, startMinutes] = startTime.split(':').map(Number);
      const [endHours, endMinutes] = endTime.split(':').map(Number);
      // Validate name
      if(name == "")
      {
        setError("Please choose a valid name")
        return
      }
      // Validate date and time
      else if (!allDay && ((startTime == null || endTime == null) || (startHours > endHours || ((startHours == endHours) && startMinutes >= endMinutes))))
      {
        setError("Please choose a valid date and time range")
        return
      }

      let start = startTime
      let end = endTime
      if(allDay)
      {
        start = "00:00"
        end = "23:59"
      }
      // Create the new session or update existing session
      if (id == null)
      {
        const response = await fetch(`/api/session`, {
            method: "POST",
            headers: {"Content-Type": "application/json"},
            body: JSON.stringify({name: name, date: date, startTime: start, endTime: end, color: color, periodNumber: selectedPeriod ?? null})
          });

        if (!response.ok) {
          setError(`Error creating session! Status: ${response.status}`)
          return
        }
      }
      else
      {
        const response = await fetch(`/api/session/${id}`, {
            method: "PUT",
            headers: {"Content-Type": "application/json"},
            body: JSON.stringify({name: name, date: date, startTime: start, endTime: end, color: color, periodNumber: selectedPeriod ?? null})
          });

        if (!response.ok) {
          setError(`Error updating session! Status: ${response.status}`)
          return
        }
      }
      onClose()
      refreshEvents()
    }
    
    return (
      <Modal centered show={isOpen} onHide={onClose} aria-labelledby="session-name">
        <ModalBody>
          <Form onSubmit={handleSave}>
              <Form.Label>Session name</Form.Label>
              <Form.Control placeholder="New session" name="sessionName" id="sessionName" value={name} onChange={(e) => setName(e.target.value)} required/>
              <Form.Label>Date</Form.Label>
              <Form.Control type="date" value={date} onChange={(e) => {setDate(e.target.value)}} required/>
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
              <Row>
                <Col>
                  <Form.Label>Color</Form.Label>
                </Col>
                <Col>
                  <Form.Label>Training period</Form.Label>
                </Col>
              </Row>
              <Row>
                <Col>
                  <Form.Control type="color" value={color} onChange={(e) => setColor(e.target.value)} required/>
                </Col>
                <Col>
                  <Form.Select value={selectedPeriod} onChange={(e) => setSelectedPeriod(e.target.value)}>
                    <option value="">None</option>
                    {periods.map((period) => (
                      <option key={period.PeriodNumber} value={period.PeriodNumber}>
                        {period.Name}
                      </option>
                    ))}
                  </Form.Select>
                </Col>
              </Row>

              <p className="text-danger">{error}</p>
              <Modal.Footer>
                <Button variant="outline-secondary" onClick={onClose}>Cancel</Button>
                <Button variant="dark" type="submit">Save</Button>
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
    const [error, setError] = useState("")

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
      if (start >= end)
      {
        setError("Please choose a valid date range")
        return
      }

      if (id == null)
      {
        const response = await fetch(`/api/period`, {
          method: "POST",
          headers: {"Content-Type": "application/json"},
          body: JSON.stringify({startDate: startDate, endDate: endDate, color: color, parentNumber: parentPeriod, name: name})
        });

        if (!response.ok) {
          setError(`Error creating training period! Status: ${response.status}`)
          return
        }
      }
      else
      {
        const response = await fetch(`/api/period/${id}`, {
          method: "PUT",
          headers: {"Content-Type": "application/json"},
          body: JSON.stringify({startDate: startDate, endDate: endDate, color: color, parentNumber: parentPeriod, name: name})
        });

        if (!response.ok) {
          setError(`Error updating training period! Status: ${response.status}`)
          return
        }
      }

      refreshEvents()
      onClose()
    }
    return (
      <Modal centered show={isOpen} onHide={onClose} aria-labelledby="period-name">
        <ModalBody>
          <Form onSubmit={handleSave}>
              <Form.Label>Period name</Form.Label>
              <Form.Control placeholder="New period" name="periodName" value={name} onChange={(e) => setName(e.target.value)} required/>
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
                  <Form.Control type="date" value={startDate} onChange={(e) => {setStartDate(e.target.value)}} required/>
                </Col>
                <Col>
                  <Form.Control type="date" value={endDate} onChange={(e) => {setEndDate(e.target.value)}} required/>
                </Col>
              </Row>
              <Form.Label>Parent period</Form.Label>
              <Form.Select>

              </Form.Select>
              <Form.Label>Color</Form.Label>
              <Form.Control type="color" value={color} onChange={(e) => setColor(e.target.value)} required/>
              <p className="text-danger">{error}</p>
              <Modal.Footer>
                <Button variant="outline-secondary" onClick={onClose}>Cancel</Button>
                <Button variant="dark" type="submit">Save</Button>
              </Modal.Footer>
          </Form>
        </ModalBody>
      </Modal>
    )
  }
}

