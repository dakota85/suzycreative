// Serves the static site from ./site and turns form posts into an email to Suzy.
// Most static files never reach this code: Cloudflare serves them directly. Only the form endpoints,
// the /cups short link and the homepage's video clips do (see wrangler.jsonc, run_worker_first).

// Event inquiries (homepage form). Two short steps: the kind of event and a name are required,
// plus a phone or an email. The date is optional, so someone still choosing a date can ask.
const INQUIRY = {
  fields: [
    ['name', 'Name'],
    ['phone', 'Phone'],
    ['email', 'Email'],
    ['event_type', 'Event'],
    ['event_date', 'Event date'],
    ['notes', 'Notes'],
    ['source', 'Came from'],
  ],
  required: ['name', 'event_type'],
  multiline: ['notes'],
  valid: (d) => Boolean(d.phone || d.email) && (!d.phone || isPhone(d.phone)) && (!d.email || isEmail(d.email)),
  prepare: (d) => { d.event_date = d.event_date ? friendlyDate(d.event_date) : 'No date yet'; },
  subject: (d) => `New inquiry: ${d.event_type}, ${d.event_date} (${d.name})`,
  replyTo: (d) => d.email,
  // With no email there is nothing to reply to, so say so instead of letting a reply go nowhere.
  closing: (d) => (d.email
    ? `Hit reply to answer ${d.name} directly${d.phone ? `, or text ${d.phone}` : ''}.`
    : `Text or call ${d.name} at ${d.phone}. They left no email, so a reply to this message will not reach them.`),
};

// Holiday cup engraving requests (/holiday-cups/).
const CUPS = {
  fields: [
    ['name', 'Name'],
    ['phone', 'Phone'],
    ['email', 'Email'],
    ['cups', 'Cups'],
    ['names', 'Engrave'],
    ['cup_type', 'Kind of cup'],
    ['delivery', 'Getting cups to Suzy'],
    ['needed_by', 'Needed by'],
    ['notes', 'Notes'],
    ['source', 'Came from'],
  ],
  required: ['name', 'phone', 'cups', 'names', 'delivery'],
  multiline: ['names', 'notes'],
  valid: (d) => isPhone(d.phone) && /^\d{1,2}$/.test(d.cups) && Number(d.cups) >= 1 && (!d.email || isEmail(d.email)),
  prepare: (d) => { d.needed_by = friendlyDate(d.needed_by); },
  subject: (d) => `Cup engraving request: ${d.name}, ${d.cups} cup${d.cups === '1' ? '' : 's'}`,
  replyTo: (d) => d.email,
  closing: (d) => `Text ${d.name} at ${d.phone} to confirm the spot.`,
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/inquiry') return handleForm(request, env, url, INQUIRY);
    if (url.pathname === '/api/cups') return handleForm(request, env, url, CUPS);
    // Short link printed on the holiday flyer: suzycreative.com/cups. Temporary (302) so it can point
    // somewhere else after the season; the utm tag shows up as "Came from: flyer" in Suzy's email.
    if (/^\/cups\/?$/i.test(url.pathname)) return Response.redirect(new URL('/holiday-cups/?utm_source=flyer', url), 302);
    if (url.pathname.startsWith('/media/') && url.pathname.endsWith('.mp4')) return serveClip(request, env);
    return env.ASSETS.fetch(request);
  },
};

// iPhones and Safari only play a video if the server can send a slice of the file on request
// (an HTTP Range request, answered with 206). Cloudflare's static file serving answers every request
// with the whole file, so the clips pass through here and are sliced. They are under 1 MB each.
async function serveClip(request, env) {
  const range = request.headers.get('Range');
  if (!range || !['GET', 'HEAD'].includes(request.method)) {
    const whole = await env.ASSETS.fetch(request);
    const headers = new Headers(whole.headers);
    headers.set('Accept-Ranges', 'bytes');
    return new Response(whole.body, { status: whole.status, headers });
  }

  // Fetch the whole clip (no Range or If-None-Match passed along), then cut out what was asked for.
  const whole = await env.ASSETS.fetch(new Request(request.url, { method: 'GET' }));
  if (whole.status !== 200) return whole;
  const bytes = await whole.arrayBuffer();
  const total = bytes.byteLength;
  const headers = new Headers(whole.headers);
  headers.set('Accept-Ranges', 'bytes');

  // One range only: "bytes=0-1", "bytes=500-" or "bytes=-500" (the last 500).
  const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  let start = match && match[1] !== '' ? Number(match[1]) : null;
  let end = match && match[2] !== '' ? Number(match[2]) : null;
  if (match && start === null && end !== null) { start = Math.max(0, total - end); end = total - 1; }
  else if (match && start !== null && end === null) end = total - 1;
  if (!match || start === null || start >= total || end < start) {
    headers.set('Content-Range', `bytes */${total}`);
    headers.delete('Content-Length');
    return new Response(null, { status: 416, headers });
  }
  end = Math.min(end, total - 1);
  headers.set('Content-Range', `bytes ${start}-${end}/${total}`);
  headers.set('Content-Length', String(end - start + 1));
  return new Response(request.method === 'HEAD' ? null : bytes.slice(start, end + 1), { status: 206, headers });
}

async function handleForm(request, env, url, kind) {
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

  // A person sends one request; a bot sends hundreds. Cap each IP at 5 a minute across both forms.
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
  for (const [key] of kind.fields) {
    data[key] = kind.multiline.includes(key) ? multiLine(form.get(key)) : oneLine(form.get(key));
  }
  if (kind.required.some((key) => !data[key]) || !kind.valid(data)) {
    return respond(false, 400, 'Please fill in the required fields.');
  }

  kind.prepare(data);
  const body = kind.fields
    .filter(([key]) => data[key])
    .map(([key, label]) => (kind.multiline.includes(key) ? `${label}:\n${data[key]}` : `${label}: ${data[key]}`))
    .join('\n');

  const message = {
    to: env.INQUIRY_TO,
    from: env.INQUIRY_FROM,
    subject: kind.subject(data),
    text: `${body}\n\n${kind.closing(data)}`,
  };
  const replyTo = kind.replyTo(data);
  if (replyTo) message.replyTo = replyTo;

  try {
    await env.INQUIRY_EMAIL.send(message);
  } catch (error) {
    // Log the failure, never the visitor's details.
    console.error('form email failed', error.code, error.message);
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

// 10 to 15 digits, however it's typed: (480) 555-0100, 480.555.0100, +1 480 555 0100.
function isPhone(value) {
  const digits = value.replace(/\D/g, '');
  return digits.length >= 10 && digits.length <= 15;
}
