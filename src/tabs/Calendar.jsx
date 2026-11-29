import React from 'react'
import { useState } from "react"
import { Calendar} from "@super-calendar/dom"
import Button from 'react-bootstrap/Button'
import Modal from 'react-bootstrap/Modal'


export default function CalendarPage() 
{
  const [date, setDate] = useState(new Date(2026, 5, 23))
  const [events, setEvents] = useState([
    {
      title: "Standup",
      start: new Date(2026, 10, 23, 9, 0),
      end: new Date(2026, 10, 23, 9, 30),
    },
  ])
  const [showSessionCreator, setShowSessionCreator] = useState(false)

  return (
    <>
      <Calendar
      mode="month"
      date={new Date()}
      events={events}
      weekStartsOn={1}
      height={520}
      onPressEvent={(event) => console.log(event.title)}
      onCreateEvent={(start, end) =>
        setEvents((prev) => [...prev, {title: "New event", start, end }])
      }
      />

      <Modal centered show={showSessionCreator} onHide={() => setShowSessionCreator(false)} aria-labelledby="session-name">
        
      </Modal>
    </>

  );
}
