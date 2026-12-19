// node --import tsx scripts/new-warnings.mjs [output directory] [built app directory]
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { createGameState, stepSimulation } from '../src/engine/simulation.ts';
import { beginTelegraph, sampleBoundary, zoneOf } from '../src/engine/telegraph.ts';
import { getCamera, project } from '../src/game/viewport.ts';
import { warningLabels } from '../src/game/warningOverlay.ts';
import { gameBrowser, sizes } from './runtime.mjs';

const [output = '.audit/s4/warnings', dist = 'dist'] = process.argv.slice(2);
await mkdir(output, { recursive: true });
const records = [];
const idle = { up: false, down: false, left: false, right: false, mouseWorldX: 0, mouseWorldY: 0 };

function scene(wave) {
  const state = createGameState({ heroId: 'guanping', difficulty: 'standard', seed: 2, botCount: 3 });
  state.wave = wave;
  state.waveState = 'spawning';
  state.enemies = [];
  state.spawnQueue = [{ kind: 'boss_epic', isBoss: true, delay: 0 },
    { kind: 'cavalry_charger', delay: 0 }, { kind: 'cavalry_charger', delay: 0 }];
  for (let i = 0; i < 8; i++) stepSimulation(state, idle, 1 / 60);
  const [boss, a, b] = state.enemies;
  Object.assign(boss, { x: 1200, y: wave === 3 ? 1210 : 1080 });
  Object.assign(a, { x: 1320, y: 1190 });
  Object.assign(b, { x: 990, y: 1120 });
  beginTelegraph(state, boss, { kind: 'circle', x: 1200, y: 1210, radius: wave === 18 ? 90 : 150 });
  boss.bossCast = { stage: 1, gap: 0 };
  const { hero, allies, enemies, kongming, towers } = state;
  return { wave, hero, allies, enemies, kongming, towers, nextCastId: state.nextCastId,
    waveState: 'fighting', elapsed: 35, hitstop: 9, timeScale: 1,
    cameraTrauma: 0, cameraX: hero.x, cameraY: hero.y, banners: [], soundQueue: [] };
}

async function freezeFrame() {
  await document.fonts.ready;
  const callbacks = new Map();
  let id = 100000;
  window.requestAnimationFrame = fn => { callbacks.set(++id, fn); return id };
  window.cancelAnimationFrame = key => callbacks.delete(key);
  for (let i = 0; i < 150 && !callbacks.size; i++) await new Promise(resolve => setTimeout(resolve, 10));
  let now = performance.now();
  const canvas = document.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const fillText = ctx.fillText;
  let text = [];
  ctx.fillText = function (...args) {
    const transform = this.getTransform();
    if (transform.a === 1 && transform.d === 1) text.push([args[0], transform.e, transform.f]);
    fillText.apply(this, args);
  };
  const frame = dt => {
    text = [];
    const ticks = [...callbacks.values()];
    callbacks.clear();
    now += dt;
    for (const tick of ticks) tick(now);
    if (!ticks.length) throw Error('missing game frame');
  };
  window.paint = (scene, camera, paths, impact) => {
    const state = window.game();
    Object.assign(state, scene);
    for (const particle of state.particles) particle.active = false;
    const { x, y, width, height } = camera;
    const pixels = () => ctx.getImageData(x, y, width, height).data;
    if (!impact) {
      frame(110);
      const image = pixels();
      const words = text;
      const timers = state.enemies.map(e => e.telegraphTimer);
      for (const e of state.enemies) e.telegraphTimer = 0;
      frame(1000 / 60);
      const background = pixels();
      const visible = paths.map(loop => loop.map(p => {
        const i = 4 * ((Math.floor(p.y) - y) * width + Math.floor(p.x) - x);
        return image[i] !== background[i] || image[i + 1] !== background[i + 1] || image[i + 2] !== background[i + 2];
      }));
      for (const [i, e] of state.enemies.entries()) e.telegraphTimer = timers[i];
      frame(1000 / 60);
      return { text: words, visible };
    }
    for (const e of state.enemies) e.telegraphTimer = 0;
    const { zone } = impact;
    Object.assign(state.particles[0], { active: true, shape: 'ring', size: zone.radius, x: zone.x, y: zone.y, vx: 0,
      vy: 0, gravity: 0, color: '#ef4444', maxLife: .35, life: .35, angle: 0, dangerImpact: impact });
    // Capture just the particle layer within one frame. Terrain antialiasing can vary between redraws.
    const original = state.particles;
    let background, image;
    state.particles = new Proxy(original, {
      get(target, key) {
        if (!image && (key === '0' || key === '1') && Math.abs(ctx.getTransform().a - camera.scale) < 1e-6) {
          if (key === '0') background = pixels();
          else image = pixels();
        }
        return target[key];
      },
    });
    const changes = [], shots = [];
    for (let step = 0; step < 21; step++) {
      background = image = null;
      frame(1000 / 60);
      if (!background || !image) throw Error('missing particle pass');
      if ([0, 8, 17].includes(step)) shots.push(canvas.toDataURL().split(',')[1]);
      const changed = i => image[i] !== background[i] || image[i + 1] !== background[i + 1] || image[i + 2] !== background[i + 2];
      let lit = 0, escaped = 0;
      for (let i = 0; i < image.length; i += 4) {
        if (!changed(i)) continue;
        const px = (i / 4 % width + x + .5) / camera.scale + camera.left - zone.x;
        const py = (Math.floor(i / 4 / width) + y + .5) / camera.scale + camera.top - zone.y;
        const dx = zone.kind === 'capsule' ? zone.fromX - zone.x : 0;
        const dy = zone.kind === 'capsule' ? zone.fromY - zone.y : 0;
        const t = Math.max(0, Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy || 1)));
        const r = Math.hypot(px - t * dx, py - t * dy);
        if (r > zone.radius + 2 / camera.scale || r < (zone.innerRadius ?? 0) - 2 / camera.scale) escaped++;
        lit++;
      }
      changes.push({ lit, escaped });
    }
    state.particles = original;
    return { changes, shots };
  };
}

const overlap = (a, b) => a.x < b.x + b.width && a.y < b.y + b.height && b.x < a.x + a.width && b.y < a.y + a.height;
await gameBrowser(async ({ page, url, errors }) => {
  await page.goto(url + '?autostart=1');
  await page.waitForFunction(() => window.game()?.elapsed > 0);
  await page.evaluate(freezeFrame);
  for (const [width, height] of [[320, 568], [568, 320], ...sizes]) {
    await page.setViewportSize({ width, height });
    async function check(name, s, count, detail = '', impactEnemy = null) {
      const key = width + 'x' + height + '-' + name;
      const camera = getCamera(s, width, height);
      const labels = impactEnemy ? [] : warningLabels(s, camera);
      assert.equal(labels.length, count, key);
      const loops = labels.flatMap(l => sampleBoundary(l.zone)).map(loop => loop
        .map(p => project(camera, p.x, p.y))
        .filter(p => p.x >= camera.x && p.x < camera.x + camera.width && p.y >= camera.y && p.y < camera.y + camera.height));
      const impact = impactEnemy && { zone: zoneOf(impactEnemy), skillType: impactEnemy.skillType };
      const result = await page.evaluate(args => window.paint(...args), [s, camera, loops, impact]);
      if (!impact && (width === 390 || ['poison-2', 'ring', 'charge'].includes(name))) {
        await page.screenshot({ path: output + '/' + key + '.png' });
      }
      if (impact) {
        for (const [i, shot] of result.shots.entries()) {
          await writeFile(output + '/' + key + '-' + i + '.png', Buffer.from(shot, 'base64'));
        }
        assert.ok(result.changes[0].lit > 0, key);
        assert.ok(result.changes.every(frame => frame.escaped === 0), key + JSON.stringify(result.changes));
        records.push({ key, changes: result.changes });
        return;
      }
      const phaseTip = name === 'ring' ? '避开外环' : name.startsWith('gap-') ? '可用天雷断二段'
        : name === 'relock' ? '二雷已锁定' : null;
      if (phaseTip) {
        const tip = page.locator('.army-news > div');
        await page.waitForFunction(text => document.querySelector('.army-news > div')?.textContent === text,
          phaseTip, { timeout: 1200, polling: 20 });
        assert(await tip.evaluate(el => el.scrollWidth <= el.clientWidth + 1), key + ' phase tip clipped');
      }
      const hud = await page.evaluate(() => [...document.querySelectorAll(
        '.command-bar,.flank-left,.flank-right,.tactical-briefing,.mandate-reserve,.battle-hud button',
      )].map(el => el.getBoundingClientRect().toJSON()).filter(r => r.width && r.height));
      assert.ok(hud.length >= 5 && !hud.some(rect => overlap(rect, camera)), key + ' HUD');
      const overflow = await page.evaluate(() => {
        const bar = document.querySelector('.command-bar').getBoundingClientRect();
        const boxes = [...document.querySelectorAll('.command-bar > *')].map(el => ({
          id: el.className, ...el.getBoundingClientRect().toJSON(),
        }));
        return boxes.filter((a, i) => a.top < bar.top - .1 || a.bottom > bar.bottom + .1 ||
          boxes.slice(i + 1).some(b => a.left < b.right - .1 && a.right > b.left + .1 &&
            a.top < b.bottom - .1 && a.bottom > b.top + .1));
      });
      assert.deepEqual(overflow, [], key + ' header ' + JSON.stringify(overflow));
      const timers = result.text.filter(([text]) => /^\d+\.\d秒$/.test(text));
      assert.equal(timers.length, count, key);
      const rows = timers.map(([, x, y], i) => {
        const label = labels[i];
        assert.ok(x >= camera.x && y >= camera.y && x + label.width <= camera.x + camera.width &&
          y + label.height <= camera.y + camera.height, key);
        Object.assign(label, { x, y });
        return result.text.filter(([, left, top]) => x === left && y === top).map(t => t[0]);
      });
      for (const [i, l] of labels.entries()) {
        assert.ok(rows[i].includes(l.name) && rows[i].includes(String(l.number)), key + JSON.stringify(rows));
        assert.ok(rows[i].includes((Math.ceil(l.seconds * 10) / 10).toFixed(1) + '秒'), key);
        if (l.offscreen) assert.ok(rows[i].includes(String(Math.round(l.distance))), key);
        assert.ok(!labels.slice(i + 1).some(other => overlap(l, other)), key + ' collision');
      }
      if (detail) assert.ok(rows[0].includes(detail), key + JSON.stringify(rows));
      if (name === 'same-direction') assert.ok(labels.every(l => l.offscreen && l.x === labels[0].x));
      const visible = loops.map((loop, i) => {
        const clear = loop.filter((p, j) => result.visible[i][j] &&
          !labels.some(l => overlap({ ...p, width: .01, height: .01 }, l))).length;
        return loop.length ? clear / loop.length : 1;
      });
      records.push({ key, rows, visible });
      assert.ok(visible.every(ratio => ratio >= .85), key + ' ' + visible.join(','));
    }
    for (const wave of [3, 6, 8, 11, 15, 18]) {
      const s = scene(wave);
      const [boss, a, b] = s.enemies;
      if (wave === 11) {
        Object.assign(boss, { x: 1088, y: 1098 });
        beginTelegraph(s, boss, { kind: 'capsule', fromX: 1088, fromY: 1098, x: 1312, y: 1322, radius: 65 });
      }
      await check(wave === 11 ? 'charge' : 'wave-' + wave, s, 1,
        ({ 6: '余2雷', 8: '余3跳', 18: '余2段' })[wave]);
      if (width === 390) await check('impact-' + wave, s, 0, '', boss);
      if (wave === 6 || wave === 18) {
        boss.bossCast = { stage: 2, gap: .4 };
        boss.telegraphTimer = 0;
        s.banners = [{ title: '狂暴二阶段', subtitle: '生命低于45%，攻击提高25%', life: 3, maxLife: 3 }];
        await check('gap-' + wave, s, 0);
        boss.bossCast.gap = 0;
        boss.telegraphTimer = .35;
        if (wave === 6) {
          boss.telegraphX += 135;
          await check('relock', s, 1, '余1雷');
        } else {
          Object.assign(boss, { telegraphKind: 'ring', telegraphInnerRadius: 130, telegraphRadius: 195 });
          beginTelegraph(s, a, { kind: 'line', x: 1200, y: 1360, radius: 75 });
          await check('ring', s, 2, '余1段');
          if (width === 390) {
            await check('impact-ring', s, 0, '', boss);
            await check('impact-rider', s, 0, '', a);
          }
        }
      }
      if (wave === 8) {
        beginTelegraph(s, a, { kind: 'line', x: 1200, y: 1360, radius: 75 });
        beginTelegraph(s, b, { kind: 'line', x: 1120, y: 1180, radius: 75 });
        Object.assign(boss, { telegraphReaction: 0, telegraphTimer: .96, telegraphMax: 1 });
        boss.bossCast.stage = 2;
        s.timeScale = 2;
        await check('poison-2', s, 3, '余2跳');
        boss.bossCast.stage = 3;
        s.timeScale = 1;
        await check('poison-3', s, 3, '余1跳');
        if (width === 390) {
          s.cameraX = 340;
          await check('same-direction', s, 3, '余1跳');
          s.cameraX = 1200;
        }
        boss.telegraphTimer = 0;
        boss.bossCast = undefined;
        await check('interrupt', s, 2);
      }
    }
    console.log(width, height, 'warning frames checked');
  }
  await writeFile(output + '/records.json', JSON.stringify({ records, errors }, null, 2));
  assert.deepEqual(errors, []);
}, { dist });
