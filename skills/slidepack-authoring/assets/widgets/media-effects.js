// Optional Slidepack component. Keep the actual media element and its playback clock.
function createMediaEffects({button, enabled = true} = {}) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const settings = new Map(), originals = new WeakMap();
  const flags = ['tilt','rotate','reflect'];
  const sliders = [
    ['swing','Swing',1,40,.5,'rotate'],
    ['speed','Speed',.25,3,.05,'rotate'],
    ['yaw','Left / right',-30,30,.5,'tilt'],
    ['pitch','Up / down',-20,20,.5,'tilt'],
    ['roll','Roll',-12,12,.05,'tilt'],
    ['depth','Size',1,30,.1,'reflect'],
    ['opacity','Strength',0,100,1,'reflect']
  ];
  const group = type => sliders.filter(s => s[5] === type).map(([name,title,min,max,step]) =>
    `<label class="sp-slider"><span>${title}</span>
      <input type="range" name="${name}" aria-label="${title}" min="${min}" max="${max}" step="${step}">
      <span data-value="${name}"></span></label>`).join('');
  const panel = document.createElement('dialog');
  panel.className = 'sp-effects';
  panel.setAttribute('aria-label','Media effects');
  panel.innerHTML = `
    <label class="sp-master"><input type="checkbox" name="enabled"> Enable effects</label>
    <fieldset><legend>This slide</legend>
      <label><input type="checkbox" name="rotate"> Rotation</label>
      ${group('rotate')}
      <div class="sp-timing"></div>
      <label><input type="checkbox" name="tilt"> Tilt</label>
      ${group('tilt')}
      <label><input type="checkbox" name="reflect"> Reflection</label>
      ${group('reflect')}
    </fieldset>
    <footer><button type="button" data-reset>Reset slide</button>
      <button type="button" data-export title="Export settings (Shift+X)">Export</button>
      <button type="button" data-done>Done</button></footer>`;
  const report = document.createElement('dialog');
  report.className = 'sp-fx-report';
  report.setAttribute('aria-label','Export media settings');
  report.innerHTML = `
    <strong>Media settings</strong>
    <label><input type="checkbox" name="all"> Include unchanged slides</label>
    <textarea readonly spellcheck="false" aria-label="Media settings text"></textarea>
    <div role="status"></div>
    <footer><button type="button" data-copy>Copy text</button>
      <button type="button" data-save>Save .txt</button>
      <button type="button" data-done>Done</button></footer>`;
  document.body.append(panel,report);
  const input = name => panel.querySelector('[name="'+name+'"]');
  const text = report.querySelector('textarea'), status = report.querySelector('[role=status]');
  const all = report.querySelector('input');
  let slide, frame, media, mirror, callback, stop, redraw;
  const visible = el => el.getClientRects().length && getComputedStyle(el).visibility === 'visible';
  const prop = key => key === 'speed' ? '--fx-period' : '--fx-'+key;
  const round = n => Number(n.toFixed(4));

  function original(el) {
    if (!originals.has(el)) {
      const css = getComputedStyle(el);
      const read = key => parseFloat(css.getPropertyValue(prop(key)));
      const inline = {};
      const values = {flags:flags.filter(flag => el.dataset.mediaFx.split(/\s+/).includes(flag)),
        period:read('speed') * (css.getPropertyValue('--fx-period').trim().endsWith('ms') ? .001 : 1)};
      for (const [key] of sliders) {
        values[key] = key === 'speed' ? 1 : read(key);
        inline[key] = el.style.getPropertyValue(prop(key));
      }
      values.opacity = round(values.opacity * 100);
      originals.set(el,{...values,inline});
    }
    // A frame can have a different aspect ratio and reflection allowance on
    // each reveal. Only the canvas receives the live depth override.
    const base = originals.get(el);
    base.depth = parseFloat(getComputedStyle(el).getPropertyValue('--fx-depth'));
    return base;
  }

  function valuesFor(section,el) {
    const base = original(el);
    const values = {...base,...settings.get(section)};
    values.period = round(base.period / values.speed);
    if (el.hasAttribute('data-no-reflect')) values.flags = values.flags.filter(f => f !== 'reflect');
    return values;
  }

  function cssValue(values,key) {
    if (key === 'depth') return values.depth+'%';
    if (key === 'opacity') return String(round(values.opacity / 100));
    return key === 'speed' ? values.period+'s' : values[key]+'deg';
  }

  function tune(values) {
    const base = original(frame);
    for (const [name,,,,,group] of sliders) {
      const control = input(name);
      const value = values[name];
      const display = group === 'reflect' ? value+'%' : name === 'speed' ? value.toFixed(2)+'×' : (name==='swing'?'±':'')+value+'°';
      control.value = value;
      control.disabled = !values.flags.includes(group);
      control.setAttribute('aria-valuetext',display);
      panel.querySelector('[data-value="'+name+'"]').textContent = display;
      if (group === 'reflect') continue;
      const next = value === base[name] ? base.inline[name] : cssValue(values,name);
      if (frame.style.getPropertyValue(prop(name)) === next) continue;
      // Preserve the current point in the sweep when changing its speed.
      const anim = name === 'speed' && frame.getAnimations().find(a => a.animationName === 'sp-media-rock');
      const phase = anim && anim.currentTime / anim.effect.getTiming().duration;
      frame.style.setProperty(prop(name),next);
      if (anim) anim.currentTime = phase * values.period * 1000;
    }
    panel.querySelector('.sp-timing').textContent = values.flags.includes('rotate')
      ? Number(values.period.toFixed(2))+' s per pass' : 'Enable rotation to adjust the swing';
  }

  function change(e) {
    const {name,checked,valueAsNumber} = e.target;
    if (name === 'enabled') enabled = checked;
    else {
      const edits = {...settings.get(slide)}, base = original(frame);
      if (flags.includes(name)) {
        edits.flags = flags.filter(key => input(key).checked);
        if (edits.flags.join(' ') === base.flags.join(' ')) delete edits.flags;
      } else if (valueAsNumber === base[name]) delete edits[name];
      else edits[name] = valueAsNumber;
      if (Object.keys(edits).length) settings.set(slide,edits);
      else settings.delete(slide);
    }
    apply();
  }

  // Report the authored units so the text can be applied directly, including
  // deliberate flat frames. Do not serialize slide HTML, private notes or paths.
  function renderReport() {
    const slides = [...document.querySelectorAll('main > section')];
    const lines = [
      'Set these media effects as defaults in the editable Slidepack deck.',
      'Match by slide ID. Apply to all marked frames and repack the deck.',
      'Keep other slides, playback, reduced motion and data-no-reflect intact.',
      'Period = seconds per pass. Empty data-media-fx = flat.',
      ''
    ];
    slides.forEach((section,i) => {
      if (!all.checked && !settings.has(section)) return;
      const frames = [...section.querySelectorAll('[data-media-fx]')];
      if (!frames.length) return;
      const title = section.dataset.title || section.querySelector('h1,h2')?.textContent.trim() || '';
      lines.push('Slide '+(i+1)+' #'+section.id+' — '+title);
      const rows = frames.map(el => {
        const values = valuesFor(section,el);
        const css = sliders.map(([k]) => prop(k)+': '+cssValue(values,k)+';');
        return 'data-media-fx="'+values.flags.join(' ')+'"\n'+css.slice(0,2).join(' ')+'\n'+css.slice(2,5).join(' ')+'\n'+css.slice(5).join(' ');
      });
      if (new Set(rows).size === 1) lines.push(rows[0]);
      else rows.forEach((row,index) => lines.push('Frame '+(index+1)+'\n'+row));
      lines.push('');
    });
    text.value = lines.join('\n');
    status.textContent = settings.size ? 'Copy or save before reloading the deck.' : 'No edits yet. Showing the current defaults.';
  }

  function exportSettings() {
    all.checked = all.disabled = !settings.size;
    renderReport();
    report.showModal();
    text.focus();
    text.setSelectionRange(0,0);
    text.scrollTop = 0;
  }
  all.onchange = renderReport;
  report.querySelector('[data-copy]').onclick = async () => {
    text.focus();
    text.select();
    try {
      await navigator.clipboard.writeText(text.value);
      status.textContent = 'Copied.';
    } catch {
      status.textContent = document.execCommand?.('copy') ? 'Copied.' : 'Text selected. Press ⌘C or Ctrl+C to copy.';
    }
  };
  report.querySelector('[data-save]').onclick = () => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([text.value],{type:'text/plain;charset=utf-8'}));
    link.download = 'slidepack-media-settings.txt';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href),30000);
  };
  report.querySelector('[data-done]').onclick = () => report.close();
  report.addEventListener('keydown',e => e.stopPropagation());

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
    redraw = draw;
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
      redraw = null;
      frame.style.removeProperty('--sp-fit');
      frame.style.removeProperty('--sp-lift');
      frame.removeAttribute('data-fx-fit');
      mirror = null;
      stop = null;
    };
  }

  function sizeReflection(values) {
    const depth = cssValue(values,'depth');
    mirror.style.setProperty('--fx-opacity',cssValue(values,'opacity'));
    // Keep the top edge in place and reserve enough space for the entire fade.
    const room = parseFloat(getComputedStyle(frame).getPropertyValue('--fx-room')) || original(frame).depth;
    const fit = Math.min(1,(100+room)/(100+values.depth));
    frame.toggleAttribute('data-fx-fit',fit < 1);
    frame.style.setProperty('--sp-fit',String(fit));
    frame.style.setProperty('--sp-lift',((fit-1)*50)+'%');
    if (mirror.style.getPropertyValue('--fx-depth') !== depth) {
      mirror.style.setProperty('--fx-depth',depth);
      // Still images and paused videos won't deliver a fresh video frame.
      redraw();
    }
  }

  function apply() {
    if (button) {
      button.hidden = !frame;
      button.setAttribute('aria-pressed',String(enabled && !reduce.matches));
    }
    if (!frame) return;
    const values = valuesFor(slide,frame);
    const active = values.flags;
    tune(values);
    const on = enabled && !reduce.matches;
    if (on && active.some(name => name !== 'reflect')) frame.dataset.fxActive = active.join(' ');
    else frame.removeAttribute('data-fx-active');
    frame.toggleAttribute('data-fx-paused', document.hidden || !!media.paused);
    if (!on || !active.includes('reflect') || document.hidden) stop?.();
    else {
      if (!mirror) reflect();
      sizeReflection(values);
    }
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
  panel.addEventListener('keydown',e => {
    e.stopPropagation();
    if (e.shiftKey && !e.metaKey && !e.altKey && !e.ctrlKey && e.key.toLowerCase() === 'x') {
      e.preventDefault();
      if (!e.repeat) exportSettings();
    }
  });
  panel.addEventListener('input',change);
  panel.addEventListener('click',e => {
    if (e.target !== panel) return;
    const r = panel.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) panel.close();
  });
  panel.querySelector('[data-export]').onclick = exportSettings;
  panel.querySelector('[data-reset]').onclick = () => {settings.delete(slide);apply()};
  panel.querySelector('[data-done]').onclick = () => panel.close();
  panel.addEventListener('close',() => slide?.focus({preventScroll:true}));
  reduce.addEventListener('change',apply);
  document.addEventListener('visibilitychange',apply);
  return {sync,open,toggle,exportSettings};
}
