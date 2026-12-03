(() => {
  const mascot = document.querySelector('.home-mascot-svg');
  if (!mascot) return;

  const titleEl = document.querySelector('.site-name');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const eyeNodes = [
    {
      ballEl: mascot.querySelector('[data-eye="left"]'),
      pupilEl: mascot.querySelector('[data-pupil="left"]'),
      cx: 88.5,
      cy: 91.0,
      maxBallOffset: 6.0,
      maxPupilOffset: 10.2,
      ballStiffness: 120,
      ballDamping: 10.5,
      snapStiffness: 210,
      snapDamping: 7.4,
      pupilStiffness: 250,
      pupilDamping: 14.5,
    },
    {
      ballEl: mascot.querySelector('[data-eye="right"]'),
      pupilEl: mascot.querySelector('[data-pupil="right"]'),
      cx: 150.0,
      cy: 86.5,
      maxBallOffset: 7.2,
      maxPupilOffset: 9.0,
      ballStiffness: 102,
      ballDamping: 9.4,
      snapStiffness: 185,
      snapDamping: 6.8,
      pupilStiffness: 235,
      pupilDamping: 13.8,
    },
  ].filter((eye) => eye.ballEl && eye.pupilEl);

  if (eyeNodes.length === 0) return;

  const state = eyeNodes.map((eye) => ({
    ...eye,
    bx: 0,
    by: 0,
    bvx: 0,
    bvy: 0,
    px: 0,
    py: 0,
    pvx: 0,
    pvy: 0,
    targetBx: 0,
    targetBy: 0,
    targetPx: 0,
    targetPy: 0,
    dragging: false,
    snapping: false,
    dragPointerId: null,
    dragStartClientX: 0,
    dragStartClientY: 0,
    dragStartBx: 0,
    dragStartBy: 0,
    lastDragX: 0,
    lastDragY: 0,
    lastDragTime: 0,
  }));

  let pointerActive = false;
  let pointerX = 0;
  let pointerY = 0;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let hasLastPointer = false;
  let rafId = null;
  let lastTime = 0;

  const MAX_DRAG_RADIUS = 92;

  const getDefaultGazePoint = () => {
    if (!titleEl) return null;
    const r = titleEl.getBoundingClientRect();
    if (!r.width && !r.height) return null;
    return {
      x: r.left + r.width * 0.5,
      y: r.top + r.height * 0.5,
    };
  };

  const getSvgScale = () => {
    const rect = mascot.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const vb = mascot.viewBox.baseVal;
    return {
      rect,
      vb,
      scaleX: rect.width / vb.width,
      scaleY: rect.height / vb.height,
    };
  };

  const computeTargets = () => {
    const metrics = getSvgScale();
    if (!metrics) return;
    const { rect, vb, scaleX, scaleY } = metrics;

    const gazePoint = pointerActive
      ? { x: pointerX, y: pointerY }
      : getDefaultGazePoint();
    const ballGain = pointerActive ? 1 : 0.45;

    for (const s of state) {
      if (s.dragging) {
        // While pulled out, the dragged pupil glances back slightly toward its socket
        const pullDist = Math.hypot(s.bx, s.by);
        if (pullDist > 0.5) {
          const pullStrength = Math.min(1, pullDist / 28);
          s.targetPx = (-s.bx / pullDist) * s.maxPupilOffset * 0.72 * pullStrength;
          s.targetPy = (-s.by / pullDist) * s.maxPupilOffset * 0.72 * pullStrength;
        } else {
          s.targetPx = 0;
          s.targetPy = 0;
        }
        continue;
      }

      if (!gazePoint) {
        s.targetBx = 0;
        s.targetBy = 0;
        s.targetPx = 0;
        s.targetPy = 0;
        continue;
      }

      const eyeScreenX = rect.left + (s.cx + s.bx - vb.x) * scaleX;
      const eyeScreenY = rect.top + (s.cy + s.by - vb.y) * scaleY;
      const dx = gazePoint.x - eyeScreenX;
      const dy = gazePoint.y - eyeScreenY;
      const dist = Math.hypot(dx, dy);

      if (dist < 0.001) {
        s.targetBx = 0;
        s.targetBy = 0;
        s.targetPx = 0;
        s.targetPy = 0;
        continue;
      }

      const ux = dx / dist;
      const uy = dy / dist;

      // Smoothly ramp eyeball sway and pupil gaze with distance
      const ballStrength = Math.tanh(dist / 260) * ballGain;
      s.targetBx = ux * s.maxBallOffset * ballStrength;
      s.targetBy = uy * s.maxBallOffset * ballStrength;

      const pupilStrength = Math.min(1, dist / 75);
      s.targetPx = ux * s.maxPupilOffset * pupilStrength;
      s.targetPy = uy * s.maxPupilOffset * pupilStrength;
    }
  };

  const applyTransforms = () => {
    for (const s of state) {
      s.ballEl.setAttribute(
        'transform',
        `translate(${s.bx.toFixed(2)} ${s.by.toFixed(2)})`
      );
      s.pupilEl.setAttribute(
        'transform',
        `translate(${s.px.toFixed(2)} ${s.py.toFixed(2)})`
      );
    }
  };

  const snapToTargets = () => {
    computeTargets();
    for (const s of state) {
      s.bx = s.targetBx;
      s.by = s.targetBy;
      s.px = s.targetPx;
      s.py = s.targetPy;
    }
    applyTransforms();
  };

  snapToTargets();

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      if (!pointerActive) snapToTargets();
    });
  }

  if (reducedMotion) {
    window.addEventListener('resize', snapToTargets, { passive: true });
    return;
  }

  const clampCircle = (x, y, maxR) => {
    const r = Math.hypot(x, y);
    if (r <= maxR || r === 0) return [x, y];
    const k = maxR / r;
    return [x * k, y * k];
  };

  const applyRubberBand = (x, y, maxR) => {
    const r = Math.hypot(x, y);
    if (r === 0) return [0, 0];
    const dampedR = maxR * Math.tanh(r / maxR);
    const k = dampedR / r;
    return [x * k, y * k];
  };

  const startLoop = () => {
    if (rafId !== null) return;
    lastTime = performance.now();
    rafId = requestAnimationFrame(tick);
  };

  const tick = (now) => {
    const dt = Math.min(0.032, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;

    computeTargets();

    let moving = false;

    for (const s of state) {
      if (!s.dragging) {
        const stiffness = s.snapping ? s.snapStiffness : s.ballStiffness;
        const damping = s.snapping ? s.snapDamping : s.ballDamping;

        const bax = (s.targetBx - s.bx) * stiffness - s.bvx * damping;
        const bay = (s.targetBy - s.by) * stiffness - s.bvy * damping;
        s.bvx += bax * dt;
        s.bvy += bay * dt;
        s.bx += s.bvx * dt;
        s.by += s.bvy * dt;

        // Generous ceiling during snap-back; tighter bound during ambient cursor follow
        const bound = s.snapping ? MAX_DRAG_RADIUS * 1.45 : s.maxBallOffset * 1.65;
        [s.bx, s.by] = clampCircle(s.bx, s.by, bound);

        if (
          s.snapping &&
          Math.hypot(s.targetBx - s.bx, s.targetBy - s.by) < 1.2 &&
          Math.hypot(s.bvx, s.bvy) < 8
        ) {
          s.snapping = false;
        }
      } else {
        moving = true;
      }

      // Spring-damper for the pupil inside the eyeball
      const pax = (s.targetPx - s.px) * s.pupilStiffness - s.pvx * s.pupilDamping;
      const pay = (s.targetPy - s.py) * s.pupilStiffness - s.pvy * s.pupilDamping;
      s.pvx += pax * dt;
      s.pvy += pay * dt;
      s.px += s.pvx * dt;
      s.py += s.pvy * dt;

      // Keep pupil strictly inside sclera
      [s.px, s.py] = clampCircle(s.px, s.py, s.maxPupilOffset);

      if (
        !s.dragging &&
        (Math.abs(s.targetBx - s.bx) > 0.01 ||
          Math.abs(s.targetBy - s.by) > 0.01 ||
          Math.abs(s.bvx) > 0.05 ||
          Math.abs(s.bvy) > 0.05 ||
          Math.abs(s.targetPx - s.px) > 0.01 ||
          Math.abs(s.targetPy - s.py) > 0.01 ||
          Math.abs(s.pvx) > 0.05 ||
          Math.abs(s.pvy) > 0.05)
      ) {
        moving = true;
      }
    }

    applyTransforms();

    if (moving) {
      rafId = requestAnimationFrame(tick);
    } else {
      rafId = null;
    }
  };

  // Drag-and-rebound handlers on each eyeball
  for (const s of state) {
    s.ballEl.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      event.stopPropagation();

      s.dragging = true;
      s.snapping = false;
      s.dragPointerId = event.pointerId;
      s.dragStartClientX = event.clientX;
      s.dragStartClientY = event.clientY;
      s.dragStartBx = s.bx;
      s.dragStartBy = s.by;
      s.lastDragX = s.bx;
      s.lastDragY = s.by;
      s.lastDragTime = performance.now();
      s.bvx = 0;
      s.bvy = 0;

      s.ballEl.classList.add('is-dragging');
      if (s.ballEl.setPointerCapture) {
        try {
          s.ballEl.setPointerCapture(event.pointerId);
        } catch {
          // Ignore if capture is unavailable
        }
      }

      pointerActive = true;
      pointerX = event.clientX;
      pointerY = event.clientY;
      startLoop();
    });

    s.ballEl.addEventListener('pointermove', (event) => {
      if (!s.dragging || event.pointerId !== s.dragPointerId) return;

      const metrics = getSvgScale();
      if (!metrics) return;

      const rawX = s.dragStartBx + (event.clientX - s.dragStartClientX) / metrics.scaleX;
      const rawY = s.dragStartBy + (event.clientY - s.dragStartClientY) / metrics.scaleY;
      const [nextBx, nextBy] = applyRubberBand(rawX, rawY, MAX_DRAG_RADIUS);

      const now = performance.now();
      const dt = Math.max(0.004, (now - s.lastDragTime) / 1000);
      const instVx = (nextBx - s.lastDragX) / dt;
      const instVy = (nextBy - s.lastDragY) / dt;
      s.bvx = s.bvx * 0.5 + instVx * 0.5;
      s.bvy = s.bvy * 0.5 + instVy * 0.5;

      s.bx = nextBx;
      s.by = nextBy;
      s.lastDragX = nextBx;
      s.lastDragY = nextBy;
      s.lastDragTime = now;

      pointerActive = true;
      pointerX = event.clientX;
      pointerY = event.clientY;
      applyTransforms();
      startLoop();
    });

    const releaseDrag = (event) => {
      if (!s.dragging || (event && event.pointerId !== s.dragPointerId)) return;

      s.dragging = false;
      s.snapping = true;
      s.dragPointerId = null;
      s.ballEl.classList.remove('is-dragging');

      // Clamp throw velocity and add a subtle pupil rattle on release
      [s.bvx, s.bvy] = clampCircle(s.bvx * 0.45, s.bvy * 0.45, 280);
      s.pvx -= s.bx * 1.4;
      s.pvy -= s.by * 1.4;
      startLoop();
    };

    s.ballEl.addEventListener('pointerup', releaseDrag);
    s.ballEl.addEventListener('pointercancel', releaseDrag);
    s.ballEl.addEventListener('lostpointercapture', releaseDrag);
  }

  window.addEventListener(
    'pointermove',
    (event) => {
      pointerActive = true;
      pointerX = event.clientX;
      pointerY = event.clientY;

      if (hasLastPointer) {
        const vx = Math.max(-45, Math.min(45, event.clientX - lastPointerX));
        const vy = Math.max(-45, Math.min(45, event.clientY - lastPointerY));
        // Subtle inertia impulse gives the eyeballs a lively wobble when flicking the cursor
        for (let i = 0; i < state.length; i += 1) {
          if (state[i].dragging) continue;
          const factor = i === 0 ? 0.55 : 0.72;
          state[i].bvx += vx * factor;
          state[i].bvy += vy * factor;
        }
      }

      lastPointerX = event.clientX;
      lastPointerY = event.clientY;
      hasLastPointer = true;
      startLoop();
    },
    { passive: true }
  );

  const resetToDefaultGaze = () => {
    if (state.some((s) => s.dragging)) return;
    pointerActive = false;
    hasLastPointer = false;
    startLoop();
  };

  document.addEventListener('mouseleave', resetToDefaultGaze);
  document.documentElement.addEventListener('pointerleave', resetToDefaultGaze);
  window.addEventListener('blur', resetToDefaultGaze);

  window.addEventListener(
    'resize',
    () => {
      if (!pointerActive) startLoop();
    },
    { passive: true }
  );

  mascot.addEventListener('pointerdown', () => {
    for (let i = 0; i < state.length; i += 1) {
      if (state[i].dragging) continue;
      const sign = i === 0 ? -1 : 1;
      state[i].snapping = true;
      state[i].bvx += sign * 58;
      state[i].bvy -= 72;
      state[i].pvx -= sign * 60;
      state[i].pvy += 45;
    }
    startLoop();
  });
})();
