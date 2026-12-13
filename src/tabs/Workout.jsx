import React, { useEffect, useState } from 'react'
import Alert from 'react-bootstrap/Alert'
import Button from 'react-bootstrap/Button'
import Form from 'react-bootstrap/Form'
import ListGroup from 'react-bootstrap/ListGroup'
import Spinner from 'react-bootstrap/Spinner'
import { apiRequest } from '../api.js'
import TemplateEditor from '../components/TemplateEditor.jsx'
import WorkoutEditor from '../components/WorkoutEditor.jsx'
import workoutIcon from '../assets/icons/dumbbell.svg'

// The catalog and personal library load independently. Null means a request is pending.
function useWorkoutList(url) {
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  // Fetch on tab open and on retry. Ignore responses after the tab closes.
  useEffect(() => {
    let ignore = false
    apiRequest(url).then((result) => {
      if (ignore) return
      if (!result.ok || !Array.isArray(result.data)) {
        setError(result.error || 'Could not load this list.')
        return
      }
      setRows(result.data)
    })
    return () => {
      ignore = true
    }
  }, [url, attempt])

  function retry() {
    setRows(null)
    setError('')
    setAttempt((current) => current + 1)
  }
  return { rows, error, retry }
}

export default function Workout() {
  const { rows: exercises, error, retry } = useWorkoutList('/api/exercises')
  const templates = useWorkoutList('/api/templates')
  const [template, setTemplate] = useState(null)
  const library = useWorkoutList('/api/workouts')
  const [search, setSearch] = useState('')
  const [editor, setEditor] = useState(null)
  const [notice, setNotice] = useState('')

  function startWorkout(exercise) {
    setEditor({
      exerciseId: exercise.ExerciseID, exerciseName: exercise.Name,
      name: exercise.Name, description: '', kind: '',
      cardioType: exercise.Name.slice(0, 60), duration: '', sets: [{ reps: '', weight: '0' }],
    })
  }

  // Search the loaded catalog so typing updates the results without another API request.
  const query = search.trim().toLowerCase()
  const matches = exercises?.filter(({ Name, Description }) => (
    Name.toLowerCase().includes(query) || Description.toLowerCase().includes(query)
  ))

  return (
    <section aria-labelledby="workout-heading">
      <h1 id="workout-heading">
        <img src={workoutIcon} alt="" width="20" height="20" /> Workout
      </h1>

      {notice && <Alert variant="success" dismissible onClose={() => setNotice('')}>{notice}</Alert>}

      <section className="mt-4" aria-labelledby="saved-workouts-heading">
        <h2 className="h6" id="saved-workouts-heading">My workouts</h2>
        {library.error ? (
          <Alert variant="danger">{library.error} <Button size="sm" variant="outline-danger" onClick={library.retry}>Retry</Button></Alert>
        ) : library.rows === null ? (
          <p role="status">Loading workouts...</p>
        ) : library.rows.length === 0 ? (
          <p className="text-secondary">Choose an exercise below to create your first workout.</p>
        ) : (
          <ListGroup as="ul" aria-labelledby="saved-workouts-heading">
            {library.rows.map(workout => (
              <ListGroup.Item as="li" key={workout.id} className="d-flex align-items-center justify-content-between gap-2">
                <div>
                  <h3 className="h6 mb-1">{workout.name}</h3>
                  <p className="small text-secondary mb-0">
                    {workout.exerciseName} · {workout.kind === 'cardio' ? `${Number(workout.duration)} min` : `${workout.sets.length} ${workout.sets.length === 1 ? 'set' : 'sets'}`}
                  </p>
                </div>
                <Button size="sm" variant="outline-dark" aria-label={`Edit ${workout.name}`} onClick={() => setEditor(workout)}>Edit</Button>
              </ListGroup.Item>
            ))}
          </ListGroup>
        )}
      </section>

      <section className="mt-4" aria-labelledby="templates-heading">
        <h2 className="h6" id="templates-heading">My templates</h2>
        {templates.error ? <Alert variant="danger">{templates.error} <Button onClick={templates.retry}>Retry</Button></Alert>
          : templates.rows === null ? <p role="status">Loading templates...</p>
          : <><Button size="sm" className="mb-2" variant="outline-dark" disabled={!library.rows} onClick={() => setTemplate({})}>Create template</Button>
            <ListGroup>{templates.rows.map(t => <ListGroup.Item key={t.TemplateNumber} className="d-flex justify-content-between align-items-center">
              {t.Name}<Button size="sm" variant="outline-dark" disabled={!library.rows} onClick={() => setTemplate(t)} aria-label={`Edit template ${t.Name}`}>Edit</Button>
            </ListGroup.Item>)}</ListGroup></>}
      </section>
      {template && <TemplateEditor template={template} workouts={library.rows ?? []} onClose={() => setTemplate(null)}
        onSaved={message => { setTemplate(null); setNotice(message); templates.retry() }} />}

      <section className="mt-4" aria-labelledby="exercise-catalog-heading">
        <h2 className="h6" id="exercise-catalog-heading">Exercise catalog</h2>

        {/* Show the search field only when there are exercises to search. */}
        {error ? (
          <Alert variant="danger" className="d-flex align-items-center justify-content-between gap-2">
            <span>{error}</span>
            <Button size="sm" variant="outline-danger" onClick={retry}>Retry</Button>
          </Alert>
        ) : exercises === null ? (
          <p className="text-secondary" role="status">
            <Spinner as="span" animation="border" size="sm" className="me-2" aria-hidden="true" />
            Loading exercises...
          </p>
        ) : exercises.length === 0 ? (
          <p className="text-secondary" role="status">No exercises are available yet.</p>
        ) : (
          <>
            <Form.Group className="mb-3" controlId="exercise-search">
              <Form.Label>Search exercises</Form.Label>
              <Form.Control type="search" value={search} onChange={(event) => setSearch(event.target.value)} />
            </Form.Group>

            {matches.length === 0 ? (
              <p className="text-secondary" role="status">No exercises match your search.</p>
            ) : (
              <ListGroup as="ul" aria-labelledby="exercise-catalog-heading">
                {matches.map((exercise) => (
                  <ListGroup.Item as="li" key={exercise.ExerciseID}>
                    <h3 className="h6 mb-1">{exercise.Name}</h3>
                    <p className="small text-secondary mb-0">{exercise.Description}</p>
                    <Button className="mt-2" size="sm" variant="outline-dark" aria-label={`Create workout with ${exercise.Name}`} onClick={() => startWorkout(exercise)}>Create workout</Button>
                  </ListGroup.Item>
                ))}
              </ListGroup>
            )}
          </>
        )}
      </section>
      {editor && (
        <WorkoutEditor initial={editor} onClose={() => setEditor(null)} onSaved={name => {
          setEditor(null)
          setNotice(`Saved “${name}”.`)
          library.retry()
        }} />
      )}
    </section>
  )
}
