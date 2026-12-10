// Small fetch wrapper so network errors and non-JSON proxy failures always return a readable error.
export async function apiRequest(url, options = {}) {
  const { body, headers, ...rest } = options
  const requestOptions = { ...rest, headers: { ...headers } }

  if (body !== undefined) {
    requestOptions.headers['Content-Type'] = 'application/json'
    requestOptions.body = JSON.stringify(body)
  }

  let response
  try {
    response = await fetch(url, requestOptions)
  } catch {
    return {
      ok: false,
      status: 0,
      data: null,
      error: 'Could not reach the server. Make sure the API is running.',
    }
  }

  const data = await response.json().catch(() => null)
  if (!response.ok) {
    const fallback = response.status >= 500
      ? 'Could not reach the server. Make sure the API is running.'
      : 'Request failed.'
    return {
      ok: false,
      status: response.status,
      data,
      error: data?.error || fallback,
    }
  }

  return { ok: true, status: response.status, data, error: '' }
}
