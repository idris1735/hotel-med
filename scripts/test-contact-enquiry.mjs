import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';

const require = createRequire(import.meta.url);
const handler = require('../api/contact-enquiry');
const originalFetch = globalThis.fetch;
const sample = {
  id: '570cb251-ad25-4bad-b0c3-1d84369dddb1',
  subject: 'comfort-suite',
  name: 'Test Guest',
  email: 'guest@example.com',
  phone: '+2348000000000',
  message: 'Do you have availability for three guests?',
  website_check: '',
};
const request = (body = sample, headers = { origin: 'https://hotelmedallion.com' }) => ({ method: 'POST', body, headers });
const reply = () => ({
  setHeader() {},
  status(code) { this.code = code; return this; },
  json(body) { this.body = body; return this; },
});

beforeEach(() => {
  process.env.RESEND_API_KEY = 'test-api-key';
  process.env.RESEND_FROM_EMAIL = 'Hotel Medallion <reservation@hotelmedallion.com>';
  process.env.HOTELOS_SUPABASE_URL = 'https://loxvlxtnqoeixmwyyihh.supabase.co';
  process.env.HOTELOS_SUPABASE_ANON_KEY = 'test-anon-key';
  process.env.WEBSITE_GATEWAY_SECRET = 'test-gateway-key';
});
afterEach(() => { globalThis.fetch = originalFetch; });

test('all suite and event subjects reach exactly the three authorised recipients', async () => {
  const sent = [];
  globalThis.fetch = async (url, options) => {
    if (url.endsWith('/website-guard')) return Response.json({ allowed: true });
    assert.equal(url, 'https://api.resend.com/emails');
    assert.match(options.headers['Idempotency-Key'], /^website-contact\/[a-f0-9-]+$/);
    const payload = JSON.parse(options.body);
    assert.equal(payload.reply_to, sample.email);
    assert.match(payload.text, /Do you have availability/);
    sent.push(payload);
    return Response.json({ id: 'provider-id' });
  };
  const topics = ['comfort-suite', 'penthouse-suite', 'one-bedroom-suite', 'event-hall', 'conference-hall', 'event'];
  for (const subject of [...topics, 'reservation', 'general', 'feedback']) {
    const response = reply();
    await handler(request({ ...sample, subject, to: 'unexpected@example.com' }), response);
    assert.deepEqual(response.body, { sent: true });
    assert.equal(response.code, 200);
  }
  for (const message of sent.slice(0, topics.length)) {
    assert.equal(message.to, 'info@hotelmedallion.com');
    assert.deepEqual(message.bcc, ['wale.adesiyan@hotelmedallion.com', 'moibiidris10@gmail.com']);
  }
  assert.equal(sent[6].to, 'reservation@hotelmedallion.com');
  assert.ok(sent.slice(6).every(message => message.bcc === undefined));
});

test('rejects invalid, cross-site and rate-limited submissions and handles mail rejection', async () => {
  globalThis.fetch = () => assert.fail('Invalid requests must never reach a service');
  for (const body of [{ ...sample, subject: 'custom' }, { ...sample, website_check: 'spam' }, { ...sample, email: 'bogus' }]) {
    const response = reply();
    await handler(request(body), response);
    assert.equal(response.code, 400);
  }
  const crossSite = reply();
  await handler(request(sample, { origin: 'https://unrelated.example' }), crossSite);
  assert.equal(crossSite.code, 403);

  globalThis.fetch = async url => {
    assert.match(url, /website-guard$/);
    return Response.json({}, { status: 429 });
  };
  const limited = reply();
  await handler(request(), limited);
  assert.equal(limited.code, 429);

  globalThis.fetch = async url => url.endsWith('/website-guard') ?
    Response.json({ allowed: true }) : Response.json({}, { status: 422 });
  const failed = reply();
  await handler(request(), failed);
  assert.equal(failed.code, 503);
  assert.equal(failed.body.sent, undefined);
});

test('suite and hall links preselect the right reason and send directly with safe retries', async () => {
  const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
  const index = read('../index.html');
  for (const target of ['penthouse-suite', 'comfort-suite', 'event-hall', 'conference-hall']) {
    assert.ok(index.includes(`/contact?enquiry=${target}#contact`));
  }
  const dom = new JSDOM(read('../contact.html'), {
    url: 'https://hotelmedallion.com/contact?enquiry=conference-hall#contact',
    runScripts: 'outside-only',
  });
  try {
    const { window } = dom;
    const calls = [];
    window.fetch = async (url, options) => {
      assert.equal(url, '/api/contact-enquiry');
      calls.push(JSON.parse(options.body));
      return calls.length === 1 ? Response.json({ error: 'Try again.' }, { status: 503 }) : Response.json({ sent: true });
    };
    window.eval(read('../assets/contact-enquiry.js'));
    const form = window.document.getElementById('contactForm');
    assert.equal(form.elements.subject.value, 'conference-hall');
    assert.match(form.elements.message.placeholder, /Event date/);
    for (const field of ['name', 'email', 'phone', 'message']) form.elements[field].value = sample[field];
    const submit = async () => {
      form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
      await new Promise(resolve => setImmediate(resolve));
    };
    await submit();
    assert.equal(form.elements.message.value, sample.message);
    assert.match(window.document.getElementById('contact-form-status').textContent, /Try again/);
    await submit();
    assert.equal(calls.length, 2);
    assert.equal(calls[0].id, calls[1].id);
    assert.equal(calls[1].subject, 'conference-hall');
    assert.equal(form.elements.message.value, '');
    assert.match(window.document.getElementById('contact-form-status').textContent, /Message sent/);
    assert.equal(window.location.protocol, 'https:');
  } finally {
    dom.window.close();
  }
});
