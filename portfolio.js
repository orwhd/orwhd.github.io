document.addEventListener('DOMContentLoaded', () => {
  const buttons = Array.from(document.querySelectorAll('.sort-button[data-filter]'));
  const projects = Array.from(document.querySelectorAll('.project[data-category]'));
  const statusEl = document.getElementById('filter-status');

  if (!buttons.length || !projects.length) return;

  const labels = {
    all: 'all projects',
    major: 'major work',
    side: 'side projects',
  };

  function applyFilter(filter) {
    let visibleCount = 0;

    projects.forEach((project) => {
      const category = project.dataset.category;
      const shouldShow = filter === 'all' || category === filter;
      project.hidden = !shouldShow;
      if (shouldShow) visibleCount += 1;
    });

    buttons.forEach((button) => {
      const isActive = button.dataset.filter === filter;
      button.setAttribute('aria-pressed', String(isActive));
    });

    if (statusEl) {
      const unit = visibleCount === 1 ? 'project' : 'projects';
      const label = labels[filter] || filter;
      statusEl.textContent = `showing ${visibleCount} ${unit} (${label})`;
    }
  }

  buttons.forEach((button) => {
    button.addEventListener('click', () => {
      applyFilter(button.dataset.filter || 'all');
    });
  });

  if (window.location.hash) {
    const target = document.getElementById(window.location.hash.slice(1));
    if (target && target.classList.contains('project')) {
      applyFilter('all');
      return;
    }
  }

  applyFilter('all');
});
