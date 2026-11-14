import React from 'react'
import Card from 'react-bootstrap/Card'
import bikeIcon from '../assets/icons/bike.svg'
import wavesIcon from '../assets/icons/waves.svg'
import footprintsIcon from '../assets/icons/footprints.svg'

// Sample session until the API can return the user’s next scheduled workout.
const nextSession = {
  time: 'Today · 5:30 PM',
  name: 'Endurance Circuit',
  trainingBlock: 'Aerobic Base',
  exercises: [
    { name: 'Easy bike', minutes: 10, icon: bikeIcon },
    { name: 'Steady row', minutes: 20, icon: wavesIcon },
    { name: 'Cool-down walk', minutes: 5, icon: footprintsIcon },
  ],
}

export default function Home({ posts }) {
  return (
    <>
      <section aria-labelledby="session-heading">
        <h1 id="session-heading">Next session</h1>
        <Card as="article" body>
          <p className="text-secondary mb-1">{nextSession.time}</p>
          <h2 className="h4">{nextSession.name}</h2>
          <p>Training block: {nextSession.trainingBlock}</p>
          <details>
            <summary>View session</summary>
            <ul>
              {nextSession.exercises.map((exercise) => (
                <li key={exercise.name}>
                  <img src={exercise.icon} alt="" width="16" height="16" /> {exercise.name} · {exercise.minutes} min
                </li>
              ))}
            </ul>
          </details>
        </Card>
      </section>

      <section className="community" aria-labelledby="community-heading">
        <h2 id="community-heading">Community</h2>
        {/* The feed uses the same fields for sample posts and posts added in the form. */}
        {posts.map((post) => (
          <Card as="article" body className="mb-2" key={post.id}>
            <p className="mb-1">
              <strong>{post.author}</strong> <span className="text-secondary">· {post.time}</span>
            </p>
            <p className="post-body">{post.body}</p>
            {post.comments.length > 0 && (
              <details>
                <summary>View {post.comments.length} comments</summary>
                {post.comments.map((comment) => (
                  <p key={comment.id}><strong>{comment.author}</strong> {comment.body}</p>
                ))}
              </details>
            )}
          </Card>
        ))}
      </section>
    </>
  )
}
