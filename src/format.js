// Dates come from MySQL as 'YYYY-MM-DD'. Adding T00:00 reads them as local dates,
// so they don't shift to the day before in time zones behind UTC.
export function formatDate(date) {
  return new Date(date + 'T00:00').toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })
}

// CreatedAt comes from MySQL as 'YYYY-MM-DD HH:MM:SS'. The T makes it a date-time JavaScript can read.
export function formatDateTime(dateTime) {
  return new Date(dateTime.replace(' ', 'T')).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

// Times come from MySQL as 'HH:MM:SS'.
export function formatTime(time) {
  return new Date('1970-01-01T' + time).toLocaleTimeString(undefined, {
    timeStyle: 'short',
  })
}
