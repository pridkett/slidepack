import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { artifacts, denyNetwork, repoRoot, watch } from './helpers.mjs';

const template = join(repoRoot, 'skills/slidepack-authoring/assets/templates/live-demo');

function buildCopy(info) {
  const source = info.outputPath('talk');
  cpSync(template, source, { recursive: true });
  const html = join(source, 'index.html');
  writeFileSync(html, readFileSync(html, 'utf8')
    .replace('Why buses bunch', 'A lesson in timing')
    .replace('Why buses<br>bunch', 'A lesson<br>in timing')
    .replace('City rhythms', 'Field studies')
    .replace('Watch the stop', 'Count the arrivals')
    .replace('id="street"', 'id="arrivals"')
    .replace('Who gains time, and who has to wait?', 'How would you explain the wait to a rider?'));
  const css = join(source, 'theme.css');
  writeFileSync(css, readFileSync(css, 'utf8')
    .replace('#faf6e9', '#eef4ff').replace('#123639', '#23224a').replace('#c03d1e', '#6336b1'));

  const cli = process.env.SLIDEPACK_BIN || join(artifacts, 'slidepack');
  const packed = info.outputPath('talk.html');
  function validate(target) {
    const report = execFileSync(cli, ['validate', '--strict', '--json', target]);
    expect(JSON.parse(report).valid).toBe(true);
  }
  validate(source);
  execFileSync(cli, ['pack', source, '-o', packed]);
  validate(packed);
  const files = execFileSync(cli, ['inspect', '--files', packed], { encoding: 'utf8' });
  expect(files.trim().split('\n')).toEqual([
    'controls.css', 'deck.js', 'demo.js', 'index.html', 'media/arrivals.webm', 'media/bus.svg', 'media/city.svg', 'presenter.js', 'theme.css',
  ]);
  return packed;
}

async function fits(frame) {
  await frame.evaluate(() => Promise.all([...document.images].map(img => img.decode())));
  const problems = await frame.evaluate(() => {
    const errors = [];
    const nav = document.querySelector('nav')?.getBoundingClientRect();
    for (const el of document.querySelectorAll('body, section, h1, h2, p, li, button, img, b, input, article, video, figure, nav')) {
      const box = el.getBoundingClientRect();
      if (!box.width) continue;
      if (box.left < -1 || box.top < -1 || box.right > innerWidth + 1 || box.bottom > innerHeight + 1 ||
          el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1 ||
          (nav && el.closest('section') && !el.matches('section, video') && box.bottom > nav.top)) {
        errors.push([el.outerHTML.slice(0, 80), box.toJSON(), el.scrollWidth, el.scrollHeight]);
      }
    }
    return errors;
  });
  expect(problems).toEqual([]);
}

test.use({ offline: true });

for (const width of [1280, 1920]) {
  test('live demo at ' + width, async ({ page }, info) => {
    const custom = !process.env.SLIDEPACK_EXAMPLE;
    const file = custom ? buildCopy(info) : process.env.SLIDEPACK_EXAMPLE;
    await page.setViewportSize({ width, height: width * 9 / 16 });
    const record = watch(page);
    await denyNetwork(page);
    await page.goto(pathToFileURL(file).href);
    await page.waitForFunction(() => window.slidepack?.diagnostics.stage === 'ready');
    const frame = page.frames().find(f => f !== page.mainFrame());
    const press = key => page.keyboard.press(key);
    const slide = async (id, view = id) => {
      await expect(frame.locator('section:visible')).toHaveId(id);
      expect(await frame.evaluate(() => location.hash)).toBe('#' + id);
      await fits(frame);
      await page.screenshot({ path: info.outputPath(view + '.png'), animations: 'disabled' });
    };

    await slide('opening');
    await expect(page.locator('#slidepack-frame')).toBeFocused();
    if (custom) {
      await expect(page).toHaveTitle('A lesson in timing');
      await expect(frame.locator('body')).toHaveCSS('color', 'rgb(35, 34, 74)');
    }
    await press('ArrowRight');
    await slide(custom ? 'arrivals' : 'street');
    const video = frame.locator('video');
    await expect.poll(() => video.evaluate(v => v.currentTime)).toBeGreaterThan(0.5);
    await expect(video).toHaveJSProperty('videoWidth', 1280);
    await expect(video).toHaveJSProperty('muted', true);
    await press('m');
    await expect(video).toHaveJSProperty('muted', false);
    await press('p');
    await expect(video).toHaveJSProperty('paused', true);
    await video.evaluate(v => { v.currentTime = 6.5; });
    await press('r');
    await expect(video).toHaveJSProperty('paused', false);
    expect(await video.evaluate(v => v.currentTime)).toBeLessThan(2);
    await press('s');
    await expect(video).toHaveJSProperty('paused', true);
    await slide('spacing');
    const [a, b] = await frame.locator('figure').evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect()));
    expect(a.width).toBeCloseTo(b.width, 0);
    expect(a.bottom).toBeCloseTo(b.bottom, 0);
    await press('PageDown');
    await slide('feedback');
    const steps = frame.locator('li:visible');
    await expect(steps).toHaveCount(1);
    await press('Space');
    await expect(steps).toHaveCount(2);
    await press('ArrowRight');
    await expect(steps).toHaveCount(3);
    await slide('feedback', 'revealed');
    await press('r');
    await expect(steps).toHaveCount(1);
    await press('s');
    await slide('dispatch');
    await press('Tab');
    await expect(frame.locator('[data-open]')).toBeFocused();
    const popup = page.waitForEvent('popup');
    await press('Enter');
    const demo = await popup;
    const demoRecord = watch(demo);
    await demo.setViewportSize(page.viewportSize());
    await expect(demo.locator('input')).toBeVisible();
    await demo.locator('input').press('End');
    await expect(demo.locator('b')).toHaveText(['11 min', '1 min']);
    await fits(demo);
    await demo.screenshot({ path: info.outputPath('simulator.png') });
    await demo.keyboard.press('Tab');
    await expect(demo.locator('button')).toBeFocused();
    const closed = demo.waitForEvent('close');
    try {
      await demo.keyboard.press('Enter');
    } catch (error) {
      // Firefox can deliver the popup's close event before acknowledging the keystroke.
      if (!demo.isClosed() || !error.message.includes('has been closed')) throw error;
    }
    await closed;
    await page.bringToFront();
    await expect(frame.locator('#dispatch')).toBeFocused();
    await press('Space');
    await slide('question');
    await press('ArrowLeft');
    await frame.evaluate(() => { window.open = () => null; });
    await frame.locator('[data-open]').click();
    await expect(frame.locator('#snapshot')).toBeVisible();
    await slide('dispatch', 'fallback');
    await expect(frame.locator('#baseline')).toBeHidden();
    await frame.locator('[data-fallback]').click();
    await expect(frame.locator('#baseline')).toBeVisible();
    await expect(frame.locator('#snapshot')).toBeHidden();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await press('Home');
    await press('ArrowRight');
    await expect(video).toBeVisible();
    await expect(video).toHaveJSProperty('paused', true);
    await press('p');
    await expect.poll(() => video.evaluate(v => v.currentTime)).toBeGreaterThan(0.1);
    await press('s');
    await press('s');
    await press('Space');
    await expect(steps).toHaveCount(2);
    await expect(frame.locator('[data-step]:visible')).toHaveCSS('animation-name', 'none');
    await press('End');
    await expect(video).toHaveJSProperty('paused', true);
    await expect(frame.locator('#question')).toBeVisible();
    for (const log of [record, demoRecord]) {
      expect(log).toEqual({ pageErrors: [], consoleErrors: [], failedRequests: [], networkRequests: [] });
    }
  });
}

test('the two builds keep cues private and synchronize the presenter', async ({ page }, info) => {
  const copy = info.outputPath('example');
  const cli = process.env.SLIDEPACK_BIN || join(artifacts, 'slidepack');
  cpSync(template, join(copy, 'deck'), { recursive: true });
  cpSync(join(template, '../../build.py'), join(copy, 'build.py'));
  const cues = join(copy, 'cues.html');
  cpSync(join(template, '../../presenter-cues.html'), cues);
  const build = () => execFileSync('python3', [join(copy, 'build.py')], {
    env: { ...process.env, SLIDEPACK_BIN: cli }, stdio: 'pipe'
  });
  const path = name => join(copy, 'dist', name + '.html');
  const phrase = 'Ask for a show of hands';
  build();
  for (const name of ['audience', 'presenter']) {
    const unpacked = join(copy, name);
    execFileSync(cli, ['unpack', path(name), '-o', unpacked]);
    const source = readFileSync(join(unpacked, 'index.html'), 'utf8');
    expect(source.includes(phrase)).toBe(name === 'presenter');
    expect(source.includes('id="speaker-notes"')).toBe(name === 'presenter');
  }
  expect(readFileSync(join(copy, 'deck/index.html'), 'utf8')).not.toContain(phrase);
  writeFileSync(cues, readFileSync(cues, 'utf8').replace('#opening', '#missing'));
  expect(build).toThrow(/unknown slide cue/);

  const record = watch(page);
  await denyNetwork(page);
  async function load(name) {
    await page.goto(pathToFileURL(path(name)).href);
    await page.waitForFunction(() => window.slidepack?.diagnostics.stage === 'ready');
    return page.frames().find(f => f !== page.mainFrame());
  }
  const press = key => page.keyboard.press(key);
  const audience = await load('audience');
  await expect(audience.locator('[data-key=n]')).toContainText('Timer');
  await audience.evaluate(() => { window.open = () => null; });
  await press('n');
  await expect(audience.locator('#blocked')).toBeVisible();
  await expect(audience.locator('#show-here')).toBeHidden();

  const frame = await load('presenter');
  const nav = frame.locator('nav');
  await frame.locator('#opening h1').click();
  await expect(frame.locator('#street')).toBeVisible();
  await press('Home');
  await press('Shift+f');
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true);
  await expect(nav).toBeHidden();
  await press('Shift+f');
  await expect(nav).toBeVisible();
  await press('h');
  await expect(nav).toBeHidden();
  await press('h');
  await press('?');
  await expect(frame.locator('#shortcuts')).toBeVisible();
  await page.screenshot({ path: info.outputPath('keys.png') });
  await press('Escape');
  await press('/');
  await frame.locator('#query').fill('delay feeds');
  await press('Enter');
  await expect(frame.locator('#feedback')).toBeVisible();
  const popup = page.waitForEvent('popup');
  await press('n');
  const notes = await popup;
  await expect(notes.locator('#next')).toContainText('Boarding time');
  await notes.locator('#advance').click();
  await expect(frame.locator('#build')).toHaveText('View 2/3');
  await expect(notes.locator('[aria-current]')).toContainText('More riders');
  await notes.locator('#start').click();
  await expect(notes.locator('#time')).not.toHaveText('00:00');
  await notes.locator('#reset').click();
  await expect(notes.locator('#time')).toHaveText('00:00');
  await notes.screenshot({ path: info.outputPath('presenter.png') });
  await notes.keyboard.press('ArrowLeft');
  await expect(frame.locator('#build')).toHaveText('View 1/3');
  await notes.locator('#select').selectOption('4');
  await expect(frame.locator('#dispatch')).toBeVisible();
  await notes.close();
  await page.bringToFront();
  await press('f');
  await expect(frame.locator('#snapshot')).toBeVisible();
  await press('ArrowLeft');
  await expect(frame.locator('#build')).toHaveText('View 3/3');
  await press('Backspace');
  await expect(frame.locator('#build')).toHaveText('View 2/3');
  await press('s');
  await press('Shift+ArrowLeft');
  await expect(frame.locator('#build')).toHaveText('View 1/3');
  await frame.locator('#track button').nth(1).click();
  await expect(frame.locator('video')).toHaveJSProperty('loop', true);
  await press('1');
  await press('Enter');
  await expect(frame.locator('#opening')).toBeVisible();
  await frame.evaluate(() => { window.open = () => null; });
  await press('n');
  await expect(frame.locator('#local-notes')).toBeHidden();
  await frame.locator('#show-here').click();
  await expect(frame.locator('#local-notes')).toContainText(phrase);
  await press('Escape');
  await expect(frame.locator('#local-notes')).toBeEmpty();
  expect(record).toEqual({ pageErrors: [], consoleErrors: [], failedRequests: [], networkRequests: [] });
});
