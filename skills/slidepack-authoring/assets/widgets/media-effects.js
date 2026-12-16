// Optional Slidepack component. Keep the actual media element and its playback clock.
function createMediaEffects({button, enabled = true} = {}) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const settings = new WeakMap();
  const panel = document.createElement('dialog');
  panel.className = 'sp-effects';
  panel.setAttribute('aria-label','Media effects');
  panel.innerHTML = `
    <label><input type="checkbox" name="enabled"> Enable effects</label>
    <fieldset><legend>This slide</legend>
      <label><input type="checkbox" name="tilt"> Tilt</label>
      <label><input type="checkbox" name="rotate"> Slow rotation</label>
      <label><input type="checkbox" name="reflect"> Reflection</label>
    </fieldset>
    <footer><button type="button">Reset slide</button><button type="button">Done</button></footer>`;
  document.body.append(panel);
  const flags = ['tilt','rotate','reflect'];
  const input = name => panel.querySelector('[name="'+name+'"]');
  let slide, frame, media, mirror, callback, stop;
  const visible = el => el.getClientRects().length && getComputedStyle(el).visibility === 'visible';

  // Only sample the strip that appears in the reflection. No media cloning,
  // duplicate decoders, pixel reads or animation loops on hidden slides.
  function reflect() {
    const source = media;
    const canvas = document.createElement('canvas');
    canvas.className = 'sp-reflection';
    canvas.setAttribute('aria-hidden','true');
    mirror = canvas;
    frame.append(canvas);
    const ctx = canvas.getContext('2d');
    const video = source.tagName === 'VIDEO';
    function draw() {
      const w = video ? source.videoWidth : source.naturalWidth;
      const h = video ? source.videoHeight : source.naturalHeight;
      if (!w || !h || (video && source.readyState < 2)) return;
      const depth = Math.max(1,Math.round(h * canvas.offsetHeight / Math.max(1,source.offsetHeight)));
      if (canvas.width !== w || canvas.height !== depth) {
        canvas.width = w;
        canvas.height = depth;
      }
      ctx.setTransform(1,0,0,-1,0,depth);
      ctx.clearRect(0,0,w,depth);
      ctx.drawImage(source,0,h-depth,w,depth,0,0,w,depth);
    }
    const events = video ? ['loadeddata','seeked','pause'] : ['load'];
    function next() {
      if (mirror !== canvas) return;
      draw();
      callback = source.requestVideoFrameCallback(next);
    }
    if (video && source.requestVideoFrameCallback) next();
    else {
      if (video) events.push('timeupdate');
      draw();
    }
    events.forEach(name => source.addEventListener(name,draw));
    stop = () => {
      if (callback != null) source.cancelVideoFrameCallback(callback);
      callback = null;
      events.forEach(name => source.removeEventListener(name,draw));
      canvas.remove();
      mirror = null;
      stop = null;
    };
  }

  function apply() {
    if (button) {
      button.hidden = !frame;
      button.setAttribute('aria-pressed',String(enabled && !reduce.matches));
    }
    if (!frame) return;
    const chosen = settings.get(slide) ?? frame.dataset.mediaFx.split(/\s+/);
    const active = flags.filter(name => chosen.includes(name) &&
      (name !== 'reflect' || !frame.hasAttribute('data-no-reflect')));
    const on = enabled && !reduce.matches;
    if (on && active.some(name => name !== 'reflect')) frame.dataset.fxActive = active.join(' ');
    else frame.removeAttribute('data-fx-active');
    frame.toggleAttribute('data-fx-paused', document.hidden || !!media.paused);
    if (!on || !active.includes('reflect') || document.hidden) stop?.();
    else if (!mirror) reflect();
    input('enabled').checked = enabled;
    input('enabled').disabled = reduce.matches;
    panel.querySelector('legend').textContent = reduce.matches ? 'Reduced motion is on' : 'This slide';
    panel.querySelector('fieldset').disabled = !on;
    for (const name of flags) {
      input(name).checked = active.includes(name);
      input(name).disabled = name === 'reflect' && frame.hasAttribute('data-no-reflect');
    }
  }
  function sync(section) {
    const target = [...section.querySelectorAll('[data-media-fx] > :is(video,img)')].find(visible);
    if (target !== media) {
      stop?.();
      frame?.removeAttribute('data-fx-active');
      frame?.removeAttribute('data-fx-paused');
      media = target;
      frame = target?.parentElement;
    }
    if (slide !== section || !target) panel.close();
    slide = section;
    apply();
  }
  function open() {
    if (!frame) return;
    const box = frame.getBoundingClientRect();
    panel.toggleAttribute('data-left',box.left + box.width/2 > innerWidth/2);
    panel.showModal();
  }
  function toggle() {
    if (!reduce.matches) enabled = !enabled;
    apply();
  }
  panel.addEventListener('keydown',e => e.stopPropagation());
  panel.addEventListener('change',e => {
    if (e.target.name === 'enabled') enabled = e.target.checked;
    else settings.set(slide,flags.filter(name => input(name).checked));
    apply();
  });
  panel.addEventListener('click',e => {
    if (e.target !== panel) return;
    const r = panel.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) panel.close();
  });
  panel.querySelector('button').onclick = () => {settings.delete(slide);apply()};
  panel.querySelector('button:last-child').onclick = () => panel.close();
  panel.addEventListener('close',() => slide?.focus({preventScroll:true}));
  reduce.addEventListener('change',apply);
  document.addEventListener('visibilitychange',apply);
  return {sync,open,toggle};
}
