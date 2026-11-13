// Serves the static site from ./site and turns inquiry-form posts into an email to Suzy.
// Static files never reach this code: Cloudflare serves them directly. Only /api/inquiry does.

const FIELDS = [
  ['name', 'Name'],
  ['company', 'Company'],
  ['email', 'Email'],
  ['phone', 'Phone'],
  ['event_date', 'Event date'],
  ['venue', 'Venue'],
  ['event_type', 'Event type'],
  ['guests', 'Guests'],
  ['items', 'Items'],
  ['source', 'Came from'],
];
const REQUIRED = ['name', 'company', 'email', 'event_date', 'venue', 'event_type'];

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/inquiry') return handleInquiry(request, env, url);
    return env.ASSETS.fetch(request);
  },
};

async function handleInquiry(request, env, url) {
  if (request.method !== 'POST') {
    return new Response('Method not allowed', { status: 405, headers: { Allow: 'POST' } });
  }

  // JS submits ask for JSON; a plain no-JS form post gets redirected to the thank-you page.
  const wantsJson = (request.headers.get('Accept') || '').includes('application/json');
  const respond = (ok, status, message) => {
    if (wantsJson) return Response.json({ success: ok, message }, { status });
    return ok ? Response.redirect(new URL('/thanks', url), 303) : new Response(message, { status });
  };

  // Only accept posts from this site's own pages.
  const origin = request.headers.get('Origin');
  if (origin && origin !== url.origin) return respond(false, 403, 'Forbidden');

  // A person sends one inquiry; a bot sends hundreds. Cap each IP at 5 a minute.
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const { success: underLimit } = await env.INQUIRY_LIMIT.limit({ key: ip });
  if (!underLimit) return respond(false, 429, 'Too many submissions. Please try again in a minute.');

  let form;
  try {
    form = await request.formData();
  } catch {
    return respond(false, 400, 'Bad request');
  }

  // The hidden checkbox is invisible to people, so only bots tick it. Pretend it worked.
  if (form.get('botcheck')) return respond(true, 200, 'ok');

  const data = {};
  for (const [key] of FIELDS) {
    data[key] = key === 'items' ? multiLine(form.get(key)) : oneLine(form.get(key));
  }
  if (REQUIRED.some((key) => !data[key]) || !isEmail(data.email)) {
    return respond(false, 400, 'Please fill in the required fields.');
  }

  data.event_date = friendlyDate(data.event_date);
  const body = FIELDS
    .filter(([key]) => data[key])
    .map(([key, label]) => `${label}: ${data[key]}`)
    .join('\n');

  try {
    await env.INQUIRY_EMAIL.send({
      to: env.INQUIRY_TO,
      from: env.INQUIRY_FROM,
      replyTo: data.email,
      subject: `New inquiry: ${data.company}, ${data.event_date}`,
      text: `${body}\n\nHit reply to answer ${data.name} directly.`,
    });
  } catch (error) {
    // Log the failure, never the visitor's details.
    console.error('inquiry email failed', error.code, error.message);
    return respond(false, 502, 'Could not send');
  }
  return respond(true, 200, 'ok');
}

// Header-bound fields (subject, reply-to) must never contain line breaks.
function oneLine(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);
}

function multiLine(value) {
  return String(value ?? '').replace(/\r\n?/g, '\n').trim().slice(0, 3000);
}

// "2026-12-05" -> "Sat, Dec 5, 2026" so the subject line reads at a glance.
function friendlyDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = new Date(`${value}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

function isEmail(value) {
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}
