import React, { useState } from 'react'
import Home from './tabs/Home.jsx'
import Workout from './tabs/Workout.jsx'
import Calendar from './tabs/Calendar.jsx'
import Profile from './tabs/Profile.jsx'

export default function App() {
  const [tab, setTab] = useState('Home')

  return (
    <>
      <nav aria-label="Main navigation">
        <button aria-current={tab === 'Home'} onClick={() => setTab('Home')}>Home</button>
        <button aria-current={tab === 'Workout'} onClick={() => setTab('Workout')}>Workout</button>
        <button aria-current={tab === 'Calendar'} onClick={() => setTab('Calendar')}>Calendar</button>
        <button aria-current={tab === 'Profile'} onClick={() => setTab('Profile')}>Profile</button>
      </nav>
      <main>
        {tab === 'Home' && <Home />}
        {tab === 'Workout' && <Workout />}
        {tab === 'Calendar' && <Calendar />}
        {tab === 'Profile' && <Profile />}
      </main>
    </>
  )
}
