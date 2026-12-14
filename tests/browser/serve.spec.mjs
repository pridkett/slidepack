import { expect, test } from '@playwright/test';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { artifactURL, artifacts, denyNetwork, presentationFrame } from './helpers.mjs';

async function navigate(page, url) {
  const response = await page.goto(url);
  const frame = await presentationFrame(page);
  const body = frame.locator('body');
  await expect(body).toHaveAttribute('data-slide', 'slide-1');
  await page.keyboard.press('ArrowRight');
  await expect(body).toHaveAttribute('data-slide', 'slide-2');
  await page.keyboard.press('ArrowLeft');
  await expect(body).toHaveAttribute('data-slide', 'slide-1');
  return response;
}

test('serve one packed deck, stop, then open the same file offline', async ({ page, request }) => {
  const deck = join(artifacts, 'fixture.html');
  const server = spawn(join(artifacts, 'slidepack'), ['serve', deck, '--port', '0', '--no-color'], {
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const closed = once(server, 'close');
  let output = '';
  server.stdout.on('data', chunk => { output += chunk; });
  try {
    await expect.poll(() => output).toContain('Ctrl+C');
    const url = output.match(/http:\/\/127\.0\.0\.1:[1-9]\d*\//)?.[0];
    expect(url).toBeTruthy();
    const response = await navigate(page, url);
    expect(response.status()).toBe(200);
    expect(await response.body()).toEqual(readFileSync(deck));
    for (const path of ['fixture.html', 'truncated.html', 'slidepack', 'assets/']) {
      expect((await request.get(url + path)).status()).toBe(404);
    }
  } finally {
    server.kill('SIGINT');
    const timeout = setTimeout(() => server.kill('SIGKILL'), 8000);
    try {
      expect(await closed).toEqual([0, null]);
    } finally {
      clearTimeout(timeout);
    }
  }

  await page.context().setOffline(true);
  await denyNetwork(page);
  await navigate(page, artifactURL('fixture.html'));
});
