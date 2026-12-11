import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

test('the website renders live standard rates and labels suite availability and hall hours', async () => {
  const fixture = {
    room_types: [{ code: 'DC', nightly_rate: 11000000 }],
    enquiry_room_types: [{ code: 'CS2', nightly_rate: 26000000 }],
    venue_rates: [{ code: 'event-hall', rate: 150000000, start: '08:00', end: '18:00' },
      { code: 'conference-hall', rate: 40000000, start: '08:00', end: '18:00' }],
  };
  const comfort = { dataset: { nightlyTariff: 'DC' } };
  const suite = { dataset: { nightlyTariff: 'CS2' } };
  const hall = { dataset: { venueTariff: 'event-hall' }, append(node) { this.hours = node.textContent; } };
  const conference = { dataset: { venueTariff: 'conference-hall' }, append(node) { this.hours = node.textContent; } };
  const suiteCard = { dataset: { enquiryRoomCode: 'CS2' }, closest: () => null, parentElement: {} };
  const elements = { '[data-nightly-tariff]': [comfort, suite], '[data-venue-tariff]': [hall, conference], '.room-price': [suiteCard] };
  const document = {
    querySelector: () => ({ textContent: '2 Bedroom Deluxe Suite' }),
    querySelectorAll: (selector) => elements[selector] ?? [],
    createElement: () => ({}), addEventListener() {}, dispatchEvent() {},
  };
  const window = { addEventListener() {} };
  vm.runInNewContext(fs.readFileSync(new URL('../assets/booking-live.js', import.meta.url), 'utf8'), {
    document, window, CustomEvent: class {}, fetch: async () => ({ ok: true, json: async () => fixture }),
  });
  await window.MedallionBooking.refreshPrices();
  assert.match(comfort.textContent, /110,000/);
  assert.match(suite.textContent, /260,000/);
  assert.match(suiteCard.textContent, /260,000.*enquire for availability/);
  assert.match(hall.textContent, /1,500,000/);
  assert.match(conference.textContent, /400,000/);
  assert.equal(hall.hours, '8 am–6 pm');
  assert.equal(conference.hours, '8 am–6 pm');
});
