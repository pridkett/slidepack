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
    .replace("case 'f':", "case 'v': effects.toggle(); return true; case 'effects': effects.open(); return true; case 'f':")
    .replace('if (!event.repeat', "if (event.shiftKey && key === 'v') key = 'effects'; if (!event.repeat"));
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
  await key('Escape');
  await key('ArrowRight');
  const video = deck.locator('video');
  await expect.poll(() => video.evaluate(v => v.currentTime)).toBeGreaterThan(.15);
  await expect(mirror).toHaveCount(1);
  await expect.poll(() => mirror.evaluate(c => c.width)).toBe(1280);
  await key('Shift+v');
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
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(active).toHaveCount(0);
  await expect(mirror).toHaveCount(0);
  expect(record).toEqual({ pageErrors: [], consoleErrors: [], failedRequests: [], networkRequests: [] });
});
