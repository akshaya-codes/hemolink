let csrf = '';
export function setCsrf(value) {
  csrf = value;
}
export async function api(path, { method = 'GET', body, key, signal } = {}) {
  const response = await fetch('/api' + path, {
    method,
    signal,
    credentials: 'same-origin',
    headers:
      method === 'GET'
        ? {}
        : {
            'Content-Type': 'application/json',
            'X-CSRF-Token': csrf,
            ...(key ? { 'Idempotency-Key': key } : {}),
          },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok && !data.outcome) {
    const err = new Error(data.error || 'Request failed.');
    err.status = response.status;
    throw err;
  }
  return data;
}
