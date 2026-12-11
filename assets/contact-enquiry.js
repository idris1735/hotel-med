(function () {
  'use strict';

  const form = document.getElementById('contactForm');
  const status = document.getElementById('contact-form-status');
  const submit = form.querySelector('button[type="submit"]');
  const subject = form.elements.subject;
  const message = form.elements.message;
  const enquiry = new URLSearchParams(window.location.search).get('enquiry');
  const selected = Array.from(subject.options).find(option => option.value === enquiry);
  if (selected) subject.value = selected.value;

  function updatePrompt() {
    const kind = subject.selectedOptions[0]?.dataset.enquiryKind;
    message.placeholder = kind === 'hall' ? 'Event date and approximate guest count'
      : kind === 'suite' ? 'Arrival and departure dates and number of guests'
      : '';
  }

  updatePrompt();
  subject.addEventListener('change', updatePrompt);
  submit.disabled = false;
  let previousBody;
  let requestId;

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (submit.disabled || !form.reportValidity()) return;
    const payload = Object.fromEntries(new FormData(form));
    const serialized = JSON.stringify(payload);
    if (serialized !== previousBody) {
      requestId = crypto.randomUUID();
      previousBody = serialized;
    }
    submit.disabled = true;
    submit.textContent = 'Sending…';
    status.textContent = '';
    try {
      const response = await fetch('/api/contact-enquiry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, id: requestId }),
        signal: AbortSignal.timeout(25000),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || result?.sent !== true) {
        throw new Error(typeof result?.error === 'string' ? result.error : '');
      }
      if (JSON.stringify(Object.fromEntries(new FormData(form))) === serialized) {
        form.reset();
        subject.value = payload.subject;
        updatePrompt();
      }
      previousBody = undefined;
      status.textContent = 'Message sent. Our team will reply to your email address.';
    } catch (error) {
      status.textContent = error.message || 'We couldn’t confirm your message was sent. Please try again or call reception.';
      if (error instanceof TypeError || error.name === 'TimeoutError') {
        status.textContent = 'We couldn’t confirm your message was sent. Please try again or call reception.';
      }
    } finally {
      submit.disabled = false;
      submit.textContent = 'Send message';
    }
  });
})();
