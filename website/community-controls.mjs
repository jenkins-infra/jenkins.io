export function feedbackSource(value, origin) {
  const url = URL.parse(value);
  if (url?.origin !== origin || !url.pathname.startsWith('/doc/') ||
      /^\/doc\/(?:feedback-form|thank-you-for-your-feedback)(?:\/|$)/.test(url.pathname)) return '';
  return url.pathname;
}

if (typeof document !== 'undefined') {
  const timezone = document.querySelector('#selected_timezone');
  if (timezone) {
    const calendar = document.querySelector('#calendar-container iframe');
    const automatic = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const update = () => {
      const url = new URL(calendar.src);
      const selected = timezone.value || automatic;
      if (selected && url.searchParams.get('ctz') !== selected) {
        url.searchParams.set('ctz', selected);
        calendar.src = url.href;
      }
    };
    timezone.addEventListener('change', update);
    document.querySelector('#calendar-timezone-controls').hidden = false;
    update();
  }

  for (const button of document.querySelectorAll('[data-event-teaser]')) {
    const teaser = document.getElementById(button.getAttribute('aria-controls'));
    const update = (expanded) => {
      teaser.classList.toggle('collapsed', !expanded);
      button.setAttribute('aria-expanded', String(expanded));
      button.textContent = expanded ? 'Show less' : 'Show more';
    };
    button.addEventListener('click', () => update(button.getAttribute('aria-expanded') === 'false'));
    update(false);
    button.hidden = false;
  }

  const storageKey = 'documentationFeedbackSource';
  const form = document.querySelector('#documentation-feedback');
  if (form) {
    const source = feedbackSource(document.referrer, location.origin);
    if (source) form.elements.namedItem('entry.322173973').value = location.origin + source;
    const a = Math.floor(Math.random() * 10) + 1;
    const b = Math.floor(Math.random() * 10) + 1;
    const answer = document.querySelector('#feedback-challenge');
    document.querySelector('#feedback-challenge-label').textContent = `Enter the sum of ${a} and ${b}`;
    answer.addEventListener('input', () => answer.setCustomValidity(''));
    form.addEventListener('submit', (event) => {
      if (Number(answer.value) !== a + b) {
        event.preventDefault();
        answer.setCustomValidity('Enter the correct sum.');
        answer.reportValidity();
        return;
      }
      try {
        if (source) sessionStorage.setItem(storageKey, source);
        else sessionStorage.removeItem(storageKey);
      } catch (error) {
        if (error.name !== 'SecurityError' && error.name !== 'QuotaExceededError') throw error;
      }
    });
    form.hidden = false;
  }
  const back = document.querySelector('#feedback-return');
  if (back) {
    try {
      const source = feedbackSource(new URL(sessionStorage.getItem(storageKey) || '/doc/', location.origin).href, location.origin);
      if (source) back.href = source;
    } catch (error) {
      if (error.name !== 'SecurityError') throw error;
    }
  }
}
