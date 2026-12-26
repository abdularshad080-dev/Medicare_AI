// Every request to the backend goes through this one function.
export async function apiGet(path) {
  const response = await fetch(`/api${path}`, { credentials: 'same-origin' });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(body?.error ?? `Request failed (${response.status})`);
    error.body = body;
    throw error;
  }
  return body;
}
