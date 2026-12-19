import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { gameBrowser, readControls, sizes } from './runtime.mjs';

const evidence = process.argv[2] ?? '.audit/phase3-hud';
const viewports = [...sizes, [568, 320], [320, 568]];
const mode = process.argv[3] ?? 'all';
await mkdir(evidence, { recursive: true });

async function assertControls(page) {
  const controls = await page.evaluate(readControls);
  for (const [i, control] of controls.entries()) {
    assert(!control.clipped && control.hit && control.w >= 43.99 && control.h >= 43.99, JSON.stringify(control));
    for (const other of controls.slice(i + 1)) {
      assert(
        control.x >= other.x + other.w - .01 || other.x >= control.x + control.w - .01 ||
        control.y >= other.y + other.h - .01 || other.y >= control.y + control.h - .01,
        `${control.name} overlaps ${other.name}`,
      );
    }
  }
  const clipped = await page.evaluate(() => {
    const range = document.createRange();
    return [...document.querySelectorAll('.mandate-reserve button, .opening-orders button')].filter(el => {
      range.selectNodeContents(el);
      const box = el.getBoundingClientRect();
      return [...range.getClientRects()].some(r =>
        r.left < box.left || r.right > box.right || r.top < box.top || r.bottom > box.bottom);
    }).map(el => el.innerText);
  });
  assert.deepEqual(clipped, []);
}

async function probeOrders(page, url, results) {
  for (const [width, height] of viewports) {
    for (const choice of ['hero', 'tower']) {
      await page.setViewportSize({ width, height });
      await page.goto(url + '?autostart=1', { waitUntil: 'domcontentloaded' });
      const order = page.locator(`[data-opening-order=${choice}]`);
      await order.waitFor();
      await assertControls(page);
      await page.evaluate(() => {
        const probe = window.openingProbe = {};
        const canvas = document.querySelector('canvas');
        document.addEventListener('click', ({ target }) => {
          if (!(target instanceof Element) || !target.closest('[data-opening-order]') || probe.issued) return;
          probe.issued = performance.now();
          requestAnimationFrame(() => {
            const report = document.querySelector('.tactical-report')?.textContent;
            probe.receipt = report ?? null;
          });
        }, { capture: true });
        function observeFrame(now) {
          if (probe.issued) {
            const event = game().opening?.firstHit?.event;
            if (event && !probe.hit) {
              probe.hit = {
                id: event.id,
                actualDamage: event.actualDamage,
                hpBefore: event.hpBefore,
                hpAfter: event.hpAfter,
                source: event.source,
                renderedId: Number(canvas.dataset.openingHitId),
                renderedDamage: Number(canvas.dataset.openingHitDamage),
                mode: canvas.dataset.openingHitMode ?? null,
                wallMs: now - probe.issued,
              };
            }
            if (probe.hit && !canvas.dataset.openingHitId) {
              probe.endMs = now - probe.issued;
              return;
            }
          }
          requestAnimationFrame(observeFrame);
        }
        requestAnimationFrame(observeFrame);
      });
      await page.waitForFunction(() => game()?.elapsed >= 2);
      const goldBefore = await page.evaluate(() => game().gold);
      await order.tap();
      await page.waitForFunction(() => window.openingProbe.hit);
      await page.screenshot({ path: `${evidence}/${width}x${height}-${choice}-hit.png` });
      await page.waitForFunction(() => window.openingProbe.endMs);
      const { receipt, hit, endMs } = await page.evaluate(() => window.openingProbe);
      assert.match(receipt, choice === 'hero' ? /已迎敌/ : /左箭塔升至2级/);
      assert.equal(hit.id, hit.renderedId);
      assert.equal(hit.actualDamage, hit.renderedDamage);
      assert(Math.abs(hit.actualDamage - (hit.hpBefore - hit.hpAfter)) < 1e-8);
      assert(hit.wallMs <= 8000, JSON.stringify({ width, height, choice, hit }));
      assert(endMs - hit.wallMs >= 750 && endMs - hit.wallMs <= 900, JSON.stringify({ hit, endMs }));
      assert.equal(hit.source.kind, choice);
      if (choice === 'hero') {
        assert(await page.evaluate(() => game().gold) > goldBefore);
      } else {
        assert.equal(hit.source.id, 'tower_gate_l');
        assert(await page.evaluate(() => game().gold) < goldBefore);
      }
      results.push({ width, height, choice, receipt, ...hit, durationMs: endMs - hit.wallMs });
      console.log(width, height, choice, hit.mode, Math.round(hit.wallMs));
    }
  }
}

async function probeReserve(page, url) {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(url + '?autostart=1', { waitUntil: 'domcontentloaded' });
  const first = page.locator('[data-action=reserve-0]');
  const second = page.locator('[data-action=reserve-1]');
  const cast = page.locator('[data-action=mandate-1]');
  await second.waitFor();
  assert.match(await first.innerText(), /奇门疾行.*下张.*3费.*就绪/s);
  assert.match(await second.innerText(), /天雷神罚.*候补.*6费.*就绪/s);
  await second.tap();
  assert.equal(await second.getAttribute('aria-pressed'), 'true');
  await page.keyboard.press('t');
  assert.equal(await first.getAttribute('aria-pressed'), 'true');
  await page.keyboard.press('t');
  assert.equal(await second.getAttribute('aria-pressed'), 'true');
  await page.evaluate(() => {
    const state = game();
    state.wave = 3;
    state.waveTimer = 300;
    state.elixir = 0;
  });
  await page.waitForFunction(() => document.querySelector('[data-mandate-brief=sky_thunder]')?.textContent.includes('已选'));
  await cast.tap();
  await page.waitForFunction(() => document.querySelector('[data-action=mandate-1]').dataset.notice === 'true');
  assert.equal(await second.getAttribute('aria-pressed'), 'true');
  await page.evaluate(() => {
    game().elixir = 10;
    const old = document.querySelector('[data-action=mandate-1]');
    old.click();
    old.click();
  });
  await page.waitForFunction(() => document.querySelector('[data-action=mandate-1] strong').textContent === '天雷神罚');
  assert.deepEqual(await page.evaluate(() => ({ hand: game().mandateHand, choice: game().mandateChoice, version: game().mandateVersion })),
    { hand: ['xuanwu_taunt', 'sky_thunder', 'wooden_ox'], choice: 0, version: 1 });
  assert.match(await page.locator('[data-mandate-brief=sky_thunder]').innerText(), /天雷 X · 6费 · 就绪/);
  assert.match(await page.locator('[data-mandate-brief=xuanwu_taunt]').innerText(), /玄武 Z · 4费 · 就绪/);
  await page.evaluate(() => { game().mandateCds.sky_thunder = 7; });
  await page.waitForFunction(() => document.querySelector('[data-mandate-brief=sky_thunder]')?.textContent.match(/6费 · [\d.]+秒/));
  await assertControls(page);
  await page.screenshot({ path: evidence + '/320x568-boss-prep.png' });

  await page.getByRole('button', { name: '[F] 铸造军需' }).tap();
  await page.getByRole('button', { name: '城防与兵书' }).tap();
  const woodOx = page.locator('dd').filter({ hasText: '孔明回25%' });
  assert.match(await woodOx.innerText(), /450→608金/);
  const upgrade = page.getByRole('button', { name: '木材升阶军令' });
  await upgrade.tap();
  assert.equal(await page.evaluate(() => game().mandateLevel), 1);
  assert.match(await page.getByText(/需要 12 木材/).innerText(), /需要 12 木材/);
  assert.equal(await page.locator('dd').count(), 5);
  await page.screenshot({ path: evidence + '/320x568-mandate-preview.png' });
  await page.evaluate(() => { game().wood = 120; });
  for (const expected of ['608→765金', '765→922金', '922→1080金', '1080金']) {
    await upgrade.tap();
    assert.match(await woodOx.innerText(), new RegExp(`赏金${expected} ·`));
  }
  assert(await page.getByRole('button', { name: '已达最高阶' }).isDisabled());
  assert.deepEqual(await page.evaluate(() => [game().mandateLevel, game().wood]), [5, 0]);
}

const results = [];
await gameBrowser(async ({ page, url, errors }) => {
  if (mode !== 'orders') await probeReserve(page, url);
  if (mode !== 'reserve') await probeOrders(page, url, results);
  assert.deepEqual(errors, []);
});
await writeFile(evidence + '/results.json', JSON.stringify(results, null, 2) + '\n');
