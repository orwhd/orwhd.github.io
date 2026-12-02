document.addEventListener('DOMContentLoaded', () => {
  initPortfolioFilter();
  initCarousels();
});

function initPortfolioFilter() {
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
}

function initCarousels() {
  const carousels = Array.from(document.querySelectorAll('.carousel'));
  if (!carousels.length) return;

  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

  carousels.forEach((carousel) => {
    const stage = carousel.querySelector('.carousel-stage');
    const track = carousel.querySelector('.carousel-track');
    const slides = Array.from(carousel.querySelectorAll('.carousel-slide'));
    const markersNav = carousel.querySelector('.carousel-markers');
    const statusEl = carousel.querySelector('[role="status"]');

    if (!stage || !track || slides.length < 2) return;

    let activeIndex = 0;
    let settledIndex = 0;
    let pendingTarget = null;
    let pendingStartScroll = null;
    let announceOnSettle = false;
    let rafPending = false;
    let fallbackTimer = null;

    const rail = document.createElement('div');
    rail.className = 'carousel-marker-rail';
    rail.style.setProperty('--slide-count', String(slides.length));
    rail.style.setProperty('--slide-progress', '0');

    const activeRect = document.createElement('span');
    activeRect.className = 'carousel-active-rect';
    activeRect.setAttribute('aria-hidden', 'true');
    rail.appendChild(activeRect);

    const markers = slides.map((slide, index) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'carousel-marker';
      btn.setAttribute('aria-label', slide.dataset.markerName || `Go to slide ${index + 1}`);
      btn.setAttribute('aria-current', index === 0 ? 'true' : 'false');
      btn.addEventListener('click', () => {
        goToSlide(index, true);
      });
      rail.appendChild(btn);
      return btn;
    });

    if (markersNav) {
      markersNav.appendChild(rail);
    }

    function getScrollProgress() {
      const maxScroll = track.scrollWidth - track.clientWidth;
      if (maxScroll <= 0) return 0;
      return Math.max(0, Math.min(slides.length - 1, (track.scrollLeft / maxScroll) * (slides.length - 1)));
    }

    function syncProgressFromScroll() {
      const progress = getScrollProgress();
      rail.style.setProperty('--slide-progress', progress.toFixed(4));
      return progress;
    }

    function getNearestIndex() {
      const trackCenter = track.scrollLeft + track.clientWidth / 2;
      let nearest = 0;
      let minDist = Infinity;
      slides.forEach((slide, i) => {
        const slideCenter = slide.offsetLeft + slide.offsetWidth / 2;
        const dist = Math.abs(slideCenter - trackCenter);
        if (dist < minDist) {
          minDist = dist;
          nearest = i;
        }
      });
      return nearest;
    }

    function setActiveMarker(index) {
      activeIndex = index;
      markers.forEach((btn, i) => {
        const desired = i === index ? 'true' : 'false';
        if (btn.getAttribute('aria-current') !== desired) {
          btn.setAttribute('aria-current', desired);
        }
      });
    }

    function goToSlide(index, announce) {
      const targetIndex = Math.max(0, Math.min(slides.length - 1, index));
      const targetSlide = slides[targetIndex];
      const delta = targetSlide.offsetLeft - track.scrollLeft;

      pendingTarget = targetIndex;
      pendingStartScroll = track.scrollLeft;
      announceOnSettle = Boolean(announce);
      setActiveMarker(targetIndex);

      if (Math.abs(delta) < 1) {
        rail.style.setProperty('--slide-progress', String(targetIndex));
        pendingTarget = null;
        pendingStartScroll = null;
        return;
      }

      track.scrollBy({
        left: delta,
        behavior: reducedMotionQuery.matches ? 'auto' : 'smooth',
      });
    }

    function onScrollSettled() {
      if (pendingTarget !== null && pendingStartScroll !== null && Math.abs(track.scrollLeft - pendingStartScroll) < 1) {
        return;
      }
      const current = getNearestIndex();
      pendingTarget = null;
      pendingStartScroll = null;
      setActiveMarker(current);
      rail.style.setProperty('--slide-progress', String(current));

      if (current !== settledIndex) {
        settledIndex = current;
        if (announceOnSettle && statusEl) {
          statusEl.textContent = `Slide ${current + 1} of ${slides.length}`;
        }
      }
      announceOnSettle = false;
    }

    if (carousel.dataset.hoverScrub === 'true') {
      stage.addEventListener('pointermove', (event) => {
        if (event.pointerType !== 'mouse') return;
        const rect = stage.getBoundingClientRect();
        if (rect.width <= 0) return;
        const ratio = Math.max(0, Math.min(0.9999, (event.clientX - rect.left) / rect.width));
        const targetIndex = Math.floor(ratio * slides.length);
        if (targetIndex !== activeIndex) {
          goToSlide(targetIndex, false);
        }
      });
    }

    track.addEventListener('scroll', () => {
      if (!rafPending) {
        rafPending = true;
        window.requestAnimationFrame(() => {
          rafPending = false;
          syncProgressFromScroll();
          if (pendingTarget === null) {
            setActiveMarker(getNearestIndex());
          }
        });
      }

      if (!('onscrollend' in window)) {
        window.clearTimeout(fallbackTimer);
        fallbackTimer = window.setTimeout(onScrollSettled, 140);
      }
    }, { passive: true });

    if ('onscrollend' in window) {
      track.addEventListener('scrollend', onScrollSettled);
    }

    track.addEventListener('pointerdown', () => {
      announceOnSettle = true;
      pendingTarget = null;
      pendingStartScroll = null;
    }, { passive: true });
  });
}
