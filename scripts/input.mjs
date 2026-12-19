import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { getCamera, project } from '../src/game/viewport.ts';

const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } });
let browser;
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext({
    viewport: { width: Number(process.env.INPUT_TEST_WIDTH ?? 390), height: Number(process.env.INPUT_TEST_HEIGHT ?? 844) },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const cdp = await context.newCDPSession(page);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.addInitScript(() => {
    Object.defineProperty(window, '__inputState', {
      get() {
        const root = document.querySelector('#root');
        const key = Reflect.ownKeys(root ?? {}).find((k) => String(k).startsWith('__reactContainer'));
        if (!key) return null;
        const fibers = [root[key].stateNode.current];
        while (fibers.length) {
          const fiber = fibers.pop();
          if (fiber.memoizedProps?.stateRef?.current) return fiber.memoizedProps.stateRef.current;
          if (fiber.sibling) fibers.push(fiber.sibling);
          if (fiber.child) fibers.push(fiber.child);
        }
        return null;
      },
    });
  });

  await page.goto(server.resolvedUrls.local[0] + '?autostart=1');
  await page.waitForFunction(() => window.__inputState?.elapsed > 0);
  const values = () => page.evaluate(() => {
    const { hero, elapsed, wave, waveTimer, cameraX, cameraY, cameraTrauma, gold, elixir, mandateHand } = window.__inputState;
    const { x, y, mp, skillCooldowns, targetX, targetY, attackTargetId } = hero;
    return { x, y, mp, skillCooldowns, targetX, targetY, attackTargetId, elapsed, wave, waveTimer, cameraX, cameraY, cameraTrauma, gold, elixir, mandateHand };
  });
  const frames = (count = 2) => page.evaluate(async (n) => {
    for (let i = 0; i < n; i++) await new Promise(requestAnimationFrame);
  }, count);
  const point = async (x, y) => {
    const { width, height } = page.viewportSize();
    return project(getCamera(await values(), width, height), x, y);
  };
  const touch = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  const tap = (p) => page.touchscreen.tap(p.x, p.y);
  const blur = () => page.evaluate(() => document.activeElement?.blur());

  await page.evaluate(() => {
    const s = window.__inputState;
    const first = s.enemies[0];
    s.hero.x = s.cameraX = 1300;
    s.hero.y = s.cameraY = 1000;
    Object.defineProperty(s, 'cameraTrauma', { configurable: true, get: () => 1, set: () => {} });
    s.elapsed = 0.42;
    s.hitstop = 10;
    s.enemies = [
      { ...first, id: 'boar-input', x: 1410, y: 1000, radius: 20 },
      { ...first, id: 'tiger-input', x: 1438, y: 1000, radius: 54 },
    ];
  });
  await frames();
  const enemy = await point(1410, 1000);
  await tap(enemy);
  assert.equal((await values()).attackTargetId, 'boar-input');
  await page.mouse.click(enemy.x, enemy.y, { button: 'right' });
  const state = await values();
  assert.equal(state.attackTargetId, null);
  const target = await point(state.targetX, state.targetY);
  assert.ok(Math.hypot(target.x - enemy.x, target.y - enemy.y) <= 2);

  const moveKey = page.getByRole('button', { name: '只移动' });
  await moveKey.tap();
  assert.equal(await moveKey.getAttribute('aria-pressed'), 'true');
  await tap(enemy);
  assert.equal(await moveKey.getAttribute('aria-pressed'), 'false');
  assert.equal((await values()).attackTargetId, null);
  await tap(enemy);
  assert.equal((await values()).attackTargetId, 'boar-input');

  const moveRect = await moveKey.boundingBox();
  const moveTouch = { x: moveRect.x + moveRect.width / 2, y: moveRect.y + moveRect.height / 2, id: 1 };
  await touch('touchStart', moveTouch);
  await touch('touchStart', moveTouch, { ...enemy, id: 2 });
  await touch('touchEnd', moveTouch);
  await touch('touchEnd');
  assert.equal(await moveKey.getAttribute('aria-pressed'), 'false');
  assert.equal((await values()).attackTargetId, null);
  console.log('PASS touch and mouse shared projection, lock selection, one-shot and held move mode');

  await page.evaluate(() => {
    const s = window.__inputState;
    s.hitstop = 0;
    Object.defineProperty(s, 'cameraTrauma', { configurable: true, writable: true, value: 0 });
    s.enemies = [];
    s.hero.targetX = s.hero.targetY = s.hero.attackTargetId = null;
  });
  await frames();
  const start = await point(1300, 1000);
  await touch('touchStart', { ...start, id: 1 });
  await touch('touchMove', { x: start.x + 40, y: start.y + 5, id: 1 });
  await page.waitForFunction(() => window.__inputState.hero.x >= 1320);
  assert.equal((await values()).y, 1000);
  await touch('touchCancel');
  const stopped = await values();
  await frames(8);
  assert.equal((await values()).x, stopped.x);
  assert.equal(stopped.targetX, null);

  const from = await point(stopped.x, stopped.y);
  await touch('touchStart', { ...from, id: 1 });
  await touch('touchMove', { x: from.x, y: from.y - 30, id: 1 });
  await page.waitForFunction((y) => window.__inputState.hero.y < y - 10, stopped.y);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  const blurred = await values();
  await touch('touchEnd');
  await frames(8);
  assert.equal((await values()).y, blurred.y);
  assert.equal((await values()).targetY, null);
  const release = await point(blurred.x, blurred.y);
  await touch('touchStart', { ...release, id: 1 });
  await touch('touchMove', { x: release.x - 36, y: release.y, id: 1 });
  await page.waitForFunction((x) => window.__inputState.hero.x < x - 10, blurred.x);
  await touch('touchEnd');
  const released = await values();
  await frames(8);
  assert.equal((await values()).x, released.x);
  assert.equal(released.targetX, null);
  console.log('PASS axial drag, release, touch cancellation and loss of focus');

  const skill = page.locator('[data-action=skill-0]');
  await page.evaluate(() => {
    const s = window.__inputState;
    s.hero.skillCooldowns[0] = 0;
    s.hero.mp = 0;
  });
  await blur();
  await page.keyboard.press('q');
  await skill.getByText('法力不足').waitFor();
  await skill.tap();
  await skill.getByText('法力不足').waitFor();
  assert.equal((await values()).skillCooldowns[0], 0);
  await skill.getByText('法力不足').waitFor({ state: 'hidden' });
  await page.evaluate(() => {
    const s = window.__inputState;
    s.hero.mp = s.hero.derived.maxMp;
    s.hero.skillCooldowns[0] = 4;
  });
  await skill.tap();
  await skill.getByText(/冷却中/).waitFor();
  await page.evaluate(() => {
    const { hero } = window.__inputState;
    hero.dead = true;
    hero.respawnTimer = 5;
  });
  await blur();
  await page.keyboard.press('q');
  await skill.getByText('英雄阵亡中').waitFor();
  await page.evaluate(() => {
    window.__inputState.hero.dead = false;
    window.__inputState.elixir = 0;
  });
  const initialHand = (await values()).mandateHand;
  await page.keyboard.press('z');
  const card = page.locator('[data-action=mandate-0]');
  await card.getByText(/玉珠不足/).waitFor();
  await card.tap();
  assert.deepEqual((await values()).mandateHand, initialHand);
  console.log('PASS shared skill and mandate failure feedback and no cost on rejected commands');

  for (const drawer of ['地图与任务', '背包与道具']) {
    await page.getByRole('button', { name: drawer, exact: true }).tap();
    await page.getByRole('dialog', { name: drawer }).waitFor();
    const paused = await values();
    await page.keyboard.press('q');
    await page.keyboard.down('d');
    await frames(8);
    const blocked = await values();
    assert.equal(blocked.elapsed, paused.elapsed);
    assert.equal(blocked.waveTimer, paused.waveTimer);
    assert.equal(blocked.mp, paused.mp);
    assert.equal(blocked.x, paused.x);
    await page.keyboard.up('d');
    await page.getByRole('button', { name: '关闭' + drawer }).tap();
    await page.waitForFunction((elapsed) => window.__inputState.elapsed > elapsed, paused.elapsed);
  }
  console.log('PASS drawer pause, input blocking and subsequent resume');

  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.httpServer.close();
}
