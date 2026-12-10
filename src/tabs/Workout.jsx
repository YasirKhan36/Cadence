import React from 'react'
import workoutIcon from '../assets/icons/dumbbell.svg'

export default function Workout() {
  return (
    <section aria-labelledby="workout-heading">
      <h1 id="workout-heading">
        <img src={workoutIcon} alt="" width="20" height="20" /> Workout
      </h1>
    </section>
  )
}
