const carousel = document.querySelector('[data-home-carousel]');
const slides = [...carousel.querySelectorAll('[data-slide]')];
const controls = carousel.querySelector('[data-carousel-controls]');
const indicators = [...controls.querySelectorAll('[data-slide-to]')];
const pause = controls.querySelector('[data-carousel-pause]');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let active = 0;
let paused = reducedMotion.matches;
let hovering = false;
let playRequested = false;
let timer;

function show(index) {
  active = (index + slides.length) % slides.length;
  slides.forEach((slide, i) => { slide.hidden = i !== active; });
  indicators.forEach((button, i) => {
    if (i === active) button.setAttribute('aria-current', 'true');
    else button.removeAttribute('aria-current');
  });
}

function schedule() {
  clearInterval(timer);
  pause.toggleAttribute('data-paused', paused);
  pause.setAttribute('aria-label', paused ? 'Play slideshow' : 'Pause slideshow');
  const focus = document.activeElement;
  const focusAllowsRotation = !carousel.contains(focus) || (focus === pause && playRequested);
  if (!paused && !hovering && focusAllowsRotation && !document.hidden) {
    timer = setInterval(() => show(active + 1), 5000);
  }
}

controls.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button === pause) {
    paused = !paused;
    playRequested = !paused;
  } else {
    paused = true;
    playRequested = false;
    show(button.hasAttribute('data-slide-to') ? Number(button.dataset.slideTo) : active + Number(button.dataset.step));
  }
  schedule();
});
carousel.addEventListener('mouseenter', () => { hovering = true; schedule(); });
carousel.addEventListener('mouseleave', () => { hovering = false; schedule(); });
carousel.addEventListener('focusin', schedule);
carousel.addEventListener('focusout', () => queueMicrotask(schedule));
document.addEventListener('visibilitychange', schedule);
reducedMotion.addEventListener('change', () => {
  paused = reducedMotion.matches;
  playRequested = false;
  schedule();
});
if (slides.length > 1) {
  controls.hidden = false;
  show(0);
  schedule();
}
