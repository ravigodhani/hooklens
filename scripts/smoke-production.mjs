import assert from 'node:assert/strict';

const [base = 'http://127.0.0.1:4000', existingSession] = process.argv.slice(2);
const payload = { event: 'hooklens.container.smoke', value: 42 };

async function request(path, options) {
  const response = await fetch(new URL(path, base), {
    ...options,
    signal: AbortSignal.timeout(5000),
  });
  assert.ok(response.ok, `${path}: HTTP ${response.status}`);
  return response;
}

const health = await (await request('/api/health')).json();
assert.equal(health.status, 'ok');

const html = await (await request('/')).text();
const asset = html.match(/src="(\/assets\/[^"\s]+\.js)"/);
assert.ok(asset, 'The production HTML should reference a built JavaScript asset');
const script = await request(asset[1]);
assert.match(script.headers.get('content-type') ?? '', /javascript/);
await script.text();

const { templates } = await (await request('/api/templates')).json();
assert.ok(templates.some(template => template.provider === 'GitHub'));

let session = existingSession;
if (!session) {
  const response = await request('/api/sessions', { method: 'POST' });
  ({ sessionId: session } = await response.json());
  assert.ok(session);
  const result = await (await request(`/hook/${encodeURIComponent(session)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })).json();
  assert.equal(result.received, true);
}

const { requests } = await (await request(`/api/sessions/${encodeURIComponent(session)}/requests`)).json();
assert.equal(requests.length, 1);
assert.deepEqual(requests[0].parsedBody, payload);
console.log(session);
