const search = document.querySelector('#pipeline-step-search');
const filter = document.querySelector('#pipeline-step-filter');
const plugins = [...document.querySelectorAll('#pipeline-step-list > li')].map((plugin) => ({
  plugin,
  label: plugin.firstElementChild.textContent.toLowerCase(),
  steps: [...plugin.querySelectorAll('ul > li')].map((step) => ({ step, label: step.textContent.toLowerCase() })),
}));

function update() {
  const query = filter.value.trim().toLowerCase();
  for (const { plugin, label, steps } of plugins) {
    const match = label.includes(query);
    for (const { step, label } of steps) step.hidden = !match && !label.includes(query);
    plugin.hidden = !match && steps.every(({ step }) => step.hidden);
  }
}

filter.addEventListener('input', update);
update();
search.hidden = false;
