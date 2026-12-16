import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { artifacts, denyNetwork, repoRoot, watch } from './helpers.mjs';

test.use({ offline: true });

test('live media effects respect playback, navigation and reduced motion', async ({ page }, info) => {
  const assets = join(repoRoot, 'skills/slidepack-authoring/assets');
  const src = info.outputPath('deck');
  const packed = info.outputPath('packed.html');
  cpSync(join(assets, 'templates/live-demo'), src, { recursive: true });
  for (const name of ['media-effects.css', 'media-effects.js']) {
    cpSync(join(assets, 'widgets', name), join(src, name));
  }
  const edit = (file, fn) => writeFileSync(join(src, file), fn(readFileSync(join(src, file), 'utf8')));
  edit('index.html', html => html
    .replace('<script defer src="deck.js">', '<link rel="stylesheet" href="media-effects.css"><script defer src="media-effects.js"></script><script defer src="deck.js">')
    .replace('<video ', '<div style="position:relative;width:70rem;height:39.375rem" data-media-fx="tilt rotate reflect"><video ')
    .replace('</video>', '</video></div>')
    .replace('class="art"', 'class="art" data-media-fx="tilt" data-no-reflect'));
  edit('deck.js', js => js
    .replace('  fromHash();', '  const effects = createMediaEffects(); fromHash();')
    .replace('function update() {', 'function update() { effects.sync(current());')
    .replace("case 'f':", "case 'export-effects': effects.exportSettings(); return true; case 'v': effects.toggle(); return true; case 'effects': effects.open(); return true; case 'f':")
    .replace('if (!event.repeat', "if (event.shiftKey && key === 'x') key = 'export-effects'; if (event.shiftKey && key === 'v') key = 'effects'; if (!event.repeat"));
  const cli = process.env.SLIDEPACK_BIN || join(artifacts, 'slidepack');
  execFileSync(cli, ['pack', src, '-o', packed]);
  execFileSync(cli, ['validate', '--strict', packed]);
  const record = watch(page);
  await denyNetwork(page);
  await page.goto(pathToFileURL(packed).href);
  await page.waitForFunction(() => window.slidepack?.diagnostics.stage === 'ready');
  const deck = page.frameLocator('#slidepack-frame');
  const key = k => page.keyboard.press(k);
  const active = deck.locator('[data-fx-active]');
  const mirror = deck.locator('.sp-reflection');
  await expect(active).toHaveAttribute('data-fx-active', 'tilt');
  await key('Shift+v');
  await expect(deck.locator('.sp-effects [name=reflect]')).toBeDisabled();
  await expect(deck.locator('.sp-effects [name=depth]')).toBeDisabled();
  await expect(deck.locator('.sp-effects [name=opacity]')).toBeDisabled();
  await key('Escape');
  await key('ArrowRight');
  const video = deck.locator('video');
  await expect.poll(() => video.evaluate(v => v.currentTime)).toBeGreaterThan(.15);
  await expect(mirror).toHaveCount(1);
  await expect.poll(() => mirror.evaluate(c => c.width)).toBe(1280);
  await key('Shift+v');
  const slider = name => deck.locator('.sp-effects [name="' + name + '"]');
  await slider('swing').press('ArrowRight');
  await slider('pitch').press('ArrowLeft');
  await slider('speed').press('ArrowRight');
  await slider('depth').press('End');
  await slider('opacity').press('ArrowRight');
  await expect(slider('depth')).toHaveValue('30');
  await expect(slider('opacity')).toHaveValue('23');
  await expect(mirror).toHaveCSS('opacity','0.23');
  await expect(active).toHaveAttribute('data-fx-fit','');
  await expect(slider('swing')).toHaveValue('5.5');
  await expect(slider('pitch')).toHaveValue('0.5');
  await expect(slider('speed')).toHaveValue('1.05');
  await key('Shift+x');
  const report = deck.locator('.sp-fx-report textarea');
  const text = await report.inputValue();
  expect(text).toContain('#street');
  expect(text).not.toContain('#opening');
  expect(text).toContain('--fx-swing: 5.5deg');
  expect(text).toContain('--fx-period: 14.2857s');
  expect(text).toContain('--fx-pitch: 0.5deg');
  expect(text).toContain('--fx-depth: 30%');
  expect(text).toContain('--fx-opacity: 0.23');
  await deck.locator('.sp-fx-report [name=all]').check();
  await expect(report).toHaveValue(/#opening/);
  await key('Escape');
  await deck.locator('.sp-effects [name=rotate]').uncheck();
  await expect(active).toHaveAttribute('data-fx-active','tilt reflect');
  await expect(video).toHaveJSProperty('paused',false);
  await key('Escape');
  await key('v');
  await expect(mirror).toHaveCount(0);
  await expect(active).toHaveCount(0);
  await key('v');
  await expect(mirror).toHaveCount(1);
  await key('ArrowRight');
  await expect(mirror).toHaveCount(0);
  await key('ArrowLeft');
  await expect(active).toHaveAttribute('data-fx-active','tilt reflect');
  await key('Shift+x');
  await expect(report).toHaveValue(/tilt reflect/);
  await key('Escape');
  await key('Shift+v');
  await deck.locator('.sp-effects [data-reset]').click();
  await expect(slider('speed')).toHaveValue('1');
  await expect(slider('swing')).toHaveValue('5');
  await expect(slider('pitch')).toHaveValue('1');
  await expect(slider('depth')).toHaveValue('6');
  await expect(slider('opacity')).toHaveValue('22');
  await expect(active).not.toHaveAttribute('data-fx-fit','');
  await key('Escape');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(active).toHaveCount(0);
  await expect(mirror).toHaveCount(0);
  expect(record).toEqual({ pageErrors: [], consoleErrors: [], failedRequests: [], networkRequests: [] });
});
