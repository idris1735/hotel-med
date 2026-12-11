const { sameOrigin, guard, uuid } = require('./_lib/hotel-os');

const HOTEL_EMAIL = 'info@hotelmedallion.com';
const RESERVATION_EMAIL = 'reservation@hotelmedallion.com';
const ENQUIRY_COPIES = ['wale.adesiyan@hotelmedallion.com', 'moibiidris10@gmail.com'];
const SUBJECTS = new Map([
  ['general', { label: 'General enquiry' }],
  ['reservation', { label: 'Reservation', reservations: true }],
  ['penthouse-suite', { label: 'Penthouse Suite', copyTeam: true }],
  ['comfort-suite', { label: 'Comfort Suite (2 bedrooms)', copyTeam: true }],
  ['one-bedroom-suite', { label: '1 Bedroom Deluxe Suite', copyTeam: true }],
  ['event-hall', { label: 'Event Hall', copyTeam: true }],
  ['conference-hall', { label: 'Conference Hall', copyTeam: true }],
  ['event', { label: 'Other event enquiry', copyTeam: true }],
  ['feedback', { label: 'Feedback' }],
]);
const LIMITS = { name: 120, email: 254, phone: 40, message: 3000 };
const UNAVAILABLE = 'We couldn’t send your message. Please try again or call reception on 0906 000 6382.';

module.exports = async function contactEnquiry(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'POST required.' });
  }
  if (!sameOrigin(req)) {
    return res.status(403).json({ error: 'Please use the form on hotelmedallion.com.' });
  }

  let body;
  try {
    if (typeof req.body === 'string' && req.body.length > 24000) throw new Error('Request too long');
    body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
  } catch {
    return res.status(400).json({ error: 'Check your details and try again.' });
  }
  const subject = SUBJECTS.get(body?.subject);
  if (!uuid(body?.id) || !subject || body.website_check ||
      !Object.entries(LIMITS).every(([field, limit]) => typeof body[field] === 'string' && body[field].length <= limit)) {
    return res.status(400).json({ error: 'Check your details and try again.' });
  }

  const name = body.name.trim();
  const email = body.email.trim();
  const phone = body.phone.trim();
  const message = body.message.trim();
  if (!name || !message || !/^[^\s<>@,;]+@[^\s<>@,;]+\.[^\s<>@,;]+$/.test(email)) {
    return res.status(400).json({ error: 'Enter your name, a valid email address and a message.' });
  }

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return res.status(503).json({ error: UNAVAILABLE });

  try {
    await guard(req, 'booking');
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': `website-contact/${body.id.toLowerCase()}`,
      },
      body: JSON.stringify({
        from: process.env.RESEND_FROM_EMAIL || `Hotel Medallion <${RESERVATION_EMAIL}>`,
        to: subject.reservations ? RESERVATION_EMAIL : HOTEL_EMAIL,
        ...(subject.copyTeam ? { bcc: ENQUIRY_COPIES } : {}),
        reply_to: email,
        subject: `Hotel Medallion website — ${subject.label}`,
        text: [subject.label, '', `Name: ${name}`, `Email: ${email}`,
          ...(phone ? [`Phone: ${phone}`] : []), '', message].join('\n'),
      }),
      signal: AbortSignal.timeout(10000),
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result?.id) {
      console.error('Contact enquiry email was not accepted', response.status);
      return res.status(503).json({ error: UNAVAILABLE });
    }
    return res.status(200).json({ sent: true });
  } catch (error) {
    if (error.status === 429) {
      return res.status(429).json({ error: 'Please wait a few minutes before trying again.' });
    }
    return res.status(503).json({ error: UNAVAILABLE });
  }
};
