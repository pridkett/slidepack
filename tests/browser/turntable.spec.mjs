import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { artifacts, denyNetwork, repoRoot, watch } from './helpers.mjs';

test.use({ offline: true });

test('the optional turntable works in a copy of the live demo', async ({ page }, info) => {
  const assets = join(repoRoot, 'skills/slidepack-authoring/assets');
  const src = info.outputPath('deck');
  const packed = info.outputPath('packed.html');
  cpSync(join(assets, 'templates/live-demo'), src, { recursive: true });
  cpSync(join(assets, 'widgets/turntable.js'), join(src, 'turntable.js'));
  const edit = (name, fn) => writeFileSync(join(src, name), fn(readFileSync(join(src, name), 'utf8')));
  edit('index.html', html => html
    .replace('<script defer src="deck.js">', '<script defer src="turntable.js"></script><script defer src="deck.js">')
    .replace('</section>', `<div data-turntable style="position:absolute;inset:25%;perspective:1000px">
      <div data-model style="height:100%;background:teal;transform-style:preserve-3d">Object</div>
    </div></section>`));
  edit('deck.js', js => js
    .replace('const markers =', `const models = new Map([...document.querySelectorAll('[data-turntable]')]
      .map(view => [view, createTurntable(view, update)]));
    const markers =`)
    .replace("const visible = [...current().querySelectorAll('video,audio')]", "const element = [...current().querySelectorAll('video,audio,[data-turntable]')]")
    .replace('if (restart ||', 'const visible = models.get(element) || element; if (restart ||')
    .replaceAll('clip.hasAttribute(', 'clip.hasAttribute?.(')
    .replace("button('p').hidden = button('m').hidden = !clip;", "button('p').hidden = !clip; button('m').hidden = !clip || !!clip.flip;")
    .replace("case 'f':", "case 'f': if (clip?.flip) { clip.flip(); break; }"));
  const cli = process.env.SLIDEPACK_BIN || join(artifacts, 'slidepack');
  execFileSync(cli, ['pack', src, '-o', packed]);
  execFileSync(cli, ['validate', '--strict', packed]);
  const record = watch(page);
  await denyNetwork(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(pathToFileURL(packed).href);
  await page.waitForFunction(() => window.slidepack?.diagnostics.stage === 'ready');
  const deck = page.frameLocator('#slidepack-frame');
  const model = deck.locator('[data-model]');
  const state = () => model.evaluate(m => m.getAnimations()[0].playState);
  await expect(model).toBeVisible();
  expect(await state()).toBe('paused');
  await expect(deck.locator('nav [data-key="m"]')).toBeHidden();
  await page.keyboard.press('p');
  await expect.poll(state).toBe('running');
  const { x, y, width, height } = await model.boundingBox();
  const cx = x + width / 2, cy = y + height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 110, cy - 30, { steps: 6 });
  await page.mouse.up();
  expect(await state()).toBe('paused');
  expect(await model.evaluate(m => m.style.transform)).toContain('rotateY');
  await page.mouse.dblclick(cx, cy);
  await expect.poll(state).toBe('running');
  expect(await model.evaluate(m => m.style.transform)).toBe('');
  expect(await model.evaluate(m => m.getAnimations()[0].currentTime)).toBeLessThan(1000);
  await expect(deck.locator('#opening')).toBeVisible();
  await page.keyboard.press('f');
  expect(await state()).toBe('paused');
  await page.keyboard.press('r');
  await expect.poll(state).toBe('running');
  await page.keyboard.press('ArrowRight');
  await expect(model).toBeHidden();
  expect(await state()).toBe('paused');
  expect(record).toEqual({ pageErrors: [], consoleErrors: [], failedRequests: [], networkRequests: [] });
});
