import assert from 'node:assert/strict';
import { gameBrowser, readControls, sizes } from './runtime.mjs';

const wheel = 'sun_moon_wheel';
const sizesToCheck = [[320, 568], [568, 320], ...sizes];
const dist = process.argv[2] ?? 'dist';

await gameBrowser(async ({ page, url, errors }) => {
  const cleanse = page.getByRole('button', { name: /^日月轮净化/ });
  const skill = i => page.locator(`[data-action=skill-${i}]`);
  const snapshot = () => page.evaluate(wheel => {
    const { hero, mandateChoice } = game();
    return {
      hp: hero.hp, mp: hero.mp, invuln: hero.invulnTimer, silence: hero.silenceTimer ?? 0,
      cds: hero.skillCooldowns, wheelCd: hero.consumableCds[wheel] ?? 0, mandateChoice, bags: hero.bags,
    };
  }, wheel);

  await page.goto(url + '?autostart=1');
  await page.waitForFunction(() => window.game()?.elapsed > 0);
  assert.equal(await cleanse.count(), 0);
  await page.evaluate(() => {
    const state = game();
    state.waveTimer = 300;
    state.enemies = [];
    state.quests.baihuSlain = true;
    state.quests.xuanwuSlain = true;
    state.gold = 2400;
    state.wood = 20;
  });
  await page.keyboard.press('F1');
  await page.keyboard.press('g');
  await page.getByRole('button', { name: '玄武开眼' }).click();
  assert(await page.evaluate(() => game().quests.turtleEyeDone));
  await page.keyboard.press('Escape');
  await page.keyboard.press('f');
  await page.getByRole('button', { name: '装备与黑市' }).click();
  const beforeShop = await page.evaluate(() => [game().gold, game().wood]);
  await page.getByRole('button', { name: '1400金 6木' }).click();
  assert.deepEqual(await page.evaluate(() => [game().gold, game().wood]), [beforeShop[0] - 1400, beforeShop[1] - 6]);
  assert((await snapshot()).bags[1].includes(wheel));
  await page.keyboard.press('Escape');
  await cleanse.waitFor();

  const initial = (await snapshot()).mandateChoice;
  await page.keyboard.press('t');
  assert.equal((await snapshot()).mandateChoice, 1 - initial);
  await page.keyboard.press('t');
  assert.equal((await snapshot()).mandateChoice, initial);
  assert.equal((await snapshot()).wheelCd, 0);

  async function prepare(silence, wheelCd = 0, bag = 1) {
    await page.evaluate(({ silence, wheelCd, bag, wheel }) => {
      const state = game();
      const hero = state.hero;
      state.hitstop = 99;
      hero.silenceTimer = silence;
      hero.hp = 200;
      hero.mp = hero.derived.maxMp;
      hero.skillCooldowns.fill(0);
      hero.consumableCds[wheel] = wheelCd;
      for (const items of hero.bags) {
        const index = items.indexOf(wheel);
        if (index !== -1) items[index] = null;
      }
      hero.bags[bag][5] = wheel;
    }, { silence, wheelCd, bag, wheel });
  }

  await prepare(0);
  await page.keyboard.press('v');
  const preemptive = await snapshot();
  assert.equal(preemptive.hp, 943);
  assert.equal(preemptive.invuln, 0);
  assert.equal(preemptive.wheelCd, 22);
  assert.equal(preemptive.mandateChoice, initial);

  await prepare(1.2, 11);
  await page.getByText('沉默 1.2秒').waitFor();
  const beforeSkill = await snapshot();
  for (const [i, key] of ['q', 'Space', 'r'].entries()) {
    const slot = skill([0, 1, 3][i]);
    assert.equal(await slot.getAttribute('data-dim'), 'true');
    await page.keyboard.press(key);
    assert.equal(await slot.getAttribute('data-notice'), 'true');
    assert.equal((await snapshot()).mp, beforeSkill.mp);
    assert.deepEqual((await snapshot()).cds, [0, 0, 0, 0]);
    await slot.tap();
    assert.equal((await snapshot()).mp, beforeSkill.mp);
  }
  await page.keyboard.press('4');
  assert.equal((await snapshot()).mp, beforeSkill.mp);
  await cleanse.tap();
  assert.deepEqual(await snapshot(), beforeSkill);

  for (const [width, height] of sizesToCheck) {
    await page.setViewportSize({ width, height });
    await prepare(1.2, 0, (width + height) % 3 ? 0 : 1);
    await page.getByRole('button', { name: '日月轮净化 [V]', exact: true }).waitFor();
    const controls = await page.evaluate(readControls);
    const items = controls.filter(control => control.name.startsWith('日月轮净化'));
    assert.equal(items.length, 1, JSON.stringify(items));
    const [item] = items;
    assert(item.hit && !item.clipped && item.w >= 43.99 && item.h >= 43.99, JSON.stringify(item));
    for (const other of controls.filter(control => control !== item)) {
      assert(
        item.x >= other.x + other.w - .01 || other.x >= item.x + item.w - .01 ||
        item.y >= other.y + other.h - .01 || other.y >= item.y + item.h - .01,
        `Cleanse overlaps ${other.name} at ${width}×${height}`,
      );
    }
    await cleanse.tap();
    const after = await snapshot();
    assert.equal(after.silence, 0);
    assert.equal(after.wheelCd, 22);
    assert.equal(after.hp, 943);
    assert.equal(after.invuln, 0);
    await page.keyboard.press('q');
    assert((await snapshot()).cds[0] > 0);
    console.log(`PASS ${width}×${height}: visible ${item.w.toFixed(1)}×${item.h.toFixed(1)}, tap and recast`);
  }

  await prepare(1.2, 0, 0);
  await page.keyboard.press('v');
  assert.equal((await snapshot()).silence, 0);
  await prepare(1.2);
  await page.getByRole('button', { name: '背包与道具' }).tap();
  const drawer = page.locator('[data-drawer=bag]');
  await drawer.getByRole('button', { name: /^日月轮净化/ }).tap();
  assert.equal((await snapshot()).silence, 0);
  assert.deepEqual(errors, []);
  console.log('PASS black market, T/V separation, active skill inputs, shared cooldown, direct and bag shortcuts');
}, { dist, width: 1440, height: 900 });
