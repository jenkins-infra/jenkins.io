(() => {
  const page = document.querySelector('#project-roadmap');
  const filters = page.querySelector('.roadmap-filters');
  const selectors = [...filters.querySelectorAll('.initiative-selector')];
  const rows = page.querySelectorAll('.category-initiatives');

  function updateFilters() {
    const selected = selectors.filter((input) => input.checked).map((input) => input.id);
    for (const row of rows) {
      let matches = false;
      for (const initiative of row.querySelectorAll('.initiative')) {
        const show = selected.length === 0 || selected.some((label) => initiative.classList.contains(label));
        if (!show) bootstrap.Tooltip.getInstance(initiative.firstElementChild)?.hide();
        initiative.hidden = !show;
        matches ||= show;
      }
      row.previousElementSibling.hidden = row.hidden = selected.length > 0 && !matches;
    }
  }

  filters.addEventListener('change', updateFilters);
  window.addEventListener('pageshow', updateFilters);
  updateFilters();
  filters.hidden = false;

  for (const link of page.querySelectorAll('[data-bs-toggle="tooltip"]')) {
    new bootstrap.Tooltip(link, { container: 'body' });
  }
  anchors.add('#jenkins-roadmap, #references');
})();
