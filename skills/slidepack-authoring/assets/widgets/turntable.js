// One turntable controls one CSS 3D object. The deck owns visibility and playback.
function createTurntable(view, changed = () => {}) {
  const model = view.querySelector('[data-model]');
  const duration = Number(view.dataset.durationMs) || 16000;
  const pose = (yaw, pitch) => 'rotateX(' + pitch + 'deg) rotateY(' + yaw + 'deg)';
  const frames = [
    [0, -21, -5], [.16, 0, 0], [.25, 0, 0], [.31, 7, 2],
    [.385, -90, -3], [.416, -90, -3], [.49, -166, -4],
    [.57, -180, 0], [.72, -180, 0], [.765, -187, 2],
    [.845, -270, -4], [.899, -270, -4], [1, -381, -5]
  ];
  const animation = model.animate(frames.map(([offset, yaw, pitch]) =>
    ({offset, transform: pose(-yaw, pitch), easing: 'ease-in-out'})
  ), {duration, iterations: Infinity, fill: 'both'});
  animation.pause();
  animation.onfinish = changed;
  let drag = null, manual = false, lastTap = null;
  view.dataset.interactive = '';
  view.style.touchAction = 'none';
  view.style.userSelect = 'none';
  view.style.cursor = 'grab';
  view.addEventListener('dragstart', event => event.preventDefault());
  view.addEventListener('click', event => event.stopPropagation());

  function angles() {
    const m = new DOMMatrixReadOnly(getComputedStyle(model).transform);
    const degrees = 180 / Math.PI;
    return {yaw: Math.atan2(m.m31, m.m11) * degrees, pitch: Math.atan2(m.m23, m.m22) * degrees};
  }

  function seek(ms) {
    if (manual) model.style.removeProperty('transform');
    manual = false;
    animation.currentTime = ms;
  }

  function restart() {
    seek(0);
    animation.play();
    changed();
  }

  view.addEventListener('dblclick', event => {
    event.preventDefault();
    event.stopPropagation();
    restart();
  });
  view.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || drag) return;
    drag = {id: event.pointerId, x: event.clientX, y: event.clientY, moved: false};
    view.setPointerCapture(drag.id);
    view.style.cursor = 'grabbing';
  });
  view.addEventListener('pointermove', event => {
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < 4) return;
      Object.assign(drag, angles(), {moved: true});
      animation.pause();
      manual = true;
      lastTap = null;
      changed();
    }
    const yaw = drag.yaw + 240 * dx / view.clientWidth;
    const pitch = Math.max(-88, Math.min(88, drag.pitch - 165 * dy / view.clientHeight));
    // Keep the authored animation intact while the user holds an inspection angle.
    const scale = 1 - (Number(view.dataset.tiltShrink) || 0) * Math.min(1, Math.abs(pitch) / 32);
    model.style.setProperty('transform', pose(yaw, pitch) + ' scale3d(' + [scale,scale,scale] + ')', 'important');
  });

  function release(event) {
    if (!drag || drag.id !== event.pointerId) return;
    const tap = !drag.moved && event.pointerType === 'touch' && event.type === 'pointerup';
    drag = null;
    view.style.cursor = 'grab';
    if (tap) {
      if (lastTap && event.timeStamp - lastTap.timeStamp < 360 &&
          Math.hypot(event.clientX - lastTap.clientX, event.clientY - lastTap.clientY) < 25) {
        lastTap = null;
        restart();
      } else lastTap = event;
    }
  }
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) view.addEventListener(name, release);

  return {
    get paused() { return ['paused', 'finished'].includes(animation.playState); },
    set loop(enabled) {
      const iterations = enabled ? Infinity : 1;
      if (iterations !== animation.effect.getTiming().iterations) {
        animation.effect.updateTiming({iterations});
        animation.currentTime %= duration;
      }
    },
    set currentTime(seconds) { seek(seconds * 1000); },
    play() {
      if (manual) {
        // Resume at the nearest key pose, including either spine.
        const {yaw} = angles();
        const distance = f => Math.abs((-f[1] - yaw + 900) % 360 - 180);
        const near = frames.reduce((a,b) => distance(a) <= distance(b) ? a : b);
        seek(near[0] * duration);
      }
      animation.play();
      return Promise.resolve();
    },
    pause() { animation.pause(); },
    flip() {
      const {yaw} = angles();
      animation.pause();
      seek(duration * (Math.abs(yaw) <= 90 ? .63 : .2));
    }
  };
}
