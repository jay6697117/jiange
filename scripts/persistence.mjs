import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
const server = await createServer({server:{host:'127.0.0.1',port:0,hmr:false}});
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  await page.addInitScript(() => {
    const store = Storage.prototype.setItem;
    window.blockSave = true;
    window.retryCalls = [];
    Storage.prototype.setItem = function (k, v) {
      if (window.blockSave && k === 'jiange_bahuang_codex_v1') throw new DOMException('Storage blocked', 'QuotaExceededError');
      return store.call(this, k, v);
    };
    window.readGame = () => {
      const root = document.querySelector('#root');
      const key = Reflect.ownKeys(root).find(k => String(k).startsWith('__reactContainer'));
      const fibers = [root[key].stateNode.current];
      while (fibers.length) {
        const f = fibers.pop();
        if (f.memoizedProps?.stateRef?.current) return f.memoizedProps.stateRef.current;
        if (f.sibling) fibers.push(f.sibling);
        if (f.child) fibers.push(f.child);
      }
      return null;
    };
  });
  const button = name => page.getByRole('button', { name, exact: true });
  const screen = () => page.locator('body').getAttribute('data-state');
  const enter = async text => {
    await page.locator('#imperial-cipher').fill(text);
    await page.locator('#imperial-cipher').press('Enter');
  };
  const game = () => page.evaluate(() => {
    const st = window.readGame();
    return { hero: st.hero.id, seed: st.seed, difficulty: st.difficulty, gold: st.gold, wood: st.wood, elapsed: st.elapsed, targetX: st.hero.targetX };
  });
  const saveRetry = () => button('重试保存').evaluate(node => {
    const props = Reflect.ownKeys(node).find(k => String(k).startsWith('__reactProps'));
    window.retryCalls.push(node[props].onClick);
  });
  const finish = async (win, recipeId) => {
    const result = await page.evaluate(async ({ win, recipeId }) => {
      const { forgeRecipe } = await import('/src/engine/simulation.ts');
      const { RECIPES } = await import('/src/engine/data.ts');
      const st = window.readGame();
      const recipe = RECIPES.find(recipe => recipe.id === recipeId);
      st.gold = recipe.goldCost;
      st.wood = recipe.woodCost;
      st.hero.bags[0] = [...recipe.ingredients, ...Array(6 - recipe.ingredients.length).fill(null)];
      st.elapsed = win ? 90 : 48;
      const forged = forgeRecipe(st, recipeId);
      if (win) {
        st.wave = st.totalWaves;
        st.waveState = 'fighting';
        st.enemies = [];
        st.spawnQueue = [];
      } else {
        st.kongming.hp = 0;
      }
      return forged;
    }, { win, recipeId });
    assert.equal(result.ok, true);
    await page.waitForFunction(() => document.body.dataset.state === 'gameover');
    assert(await page.getByText('铸造次数 1', { exact: false }).isVisible());
  };
  await page.goto(server.resolvedUrls.local[0]);
  await button('武将与密令').click();
  await enter('fazheng');
  await saveRetry();
  await enter('zhaoyun');
  await saveRetry();
  await enter('beidiwang');
  await page.getByRole('button', { name: /敌弱/ }).click();
  await page.getByRole('button', { name: /出征剑阁/ }).click();
  const original = await game();
  assert.equal(original.hero, 'zhaoyun');
  assert.equal(original.difficulty, 'casual');
  assert.equal(original.gold, 1750);
  assert.equal(original.wood, 18);
  await button('重新开始').dblclick();
  assert.equal(await screen(), 'paused');
  assert.equal(await page.getByRole('dialog').count(), 1);
  assert.equal(await page.evaluate(() => document.activeElement?.textContent?.trim()), '继续本局');
  const frozen = await game();
  await page.keyboard.press('KeyP');
  await page.keyboard.press('KeyQ');
  await page.waitForTimeout(120);
  assert.equal((await game()).elapsed, frozen.elapsed);
  await page.keyboard.press('Enter');
  assert.equal(await screen(), 'playing');
  assert.equal((await game()).seed, original.seed);
  await button('暂停游戏').click();
  for (const action of ['返回主界面', '重新开局']) {
    const bounds = await button(action).boundingBox();
    await page.mouse.dblclick(bounds.x + bounds.width / 2, bounds.y + 6, { delay: 35 });
    assert(await button('确认' + action).isVisible(), 'Double click bypassed confirmation: ' + action);
    assert.equal((await game()).seed, original.seed);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(520);
  }
  await button('返回主界面').click();
  assert(await button('确认返回主界面').isVisible());
  await page.keyboard.press('Escape');
  assert.equal(await screen(), 'paused');
  assert(await button('继续征战').isVisible());
  await button('重新开局').click();
  const bounds = await button('确认重新开局').boundingBox();
  await page.mouse.dblclick(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2, { delay: 45 });
  assert.equal(await screen(), 'playing');
  const restarted = await game();
  assert.notEqual(restarted.seed, original.seed);
  assert.equal(restarted.hero, original.hero);
  assert.equal(restarted.difficulty, original.difficulty);
  assert.equal(restarted.gold, original.gold);
  assert.equal(restarted.wood, original.wood);
  assert.equal(restarted.targetX, null, 'double-click through restart moved the new hero');
  await page.evaluate(() => { window.readGame().gold = 4750; });
  await page.keyboard.press('f');
  await button('城防与兵书').click();
  await button('智力 +60').click();
  assert.equal((await game()).gold, 0);
  assert.equal(await page.evaluate(() => window.readGame().hero.bonusInt), 60);
  await page.keyboard.press('Escape');
  await page.setViewportSize({width:844,height:390});
  await page.keyboard.press('F1');
  await page.keyboard.press('g');
  await page.evaluate(() => {
    const s = window.readGame();
    s.kongming.hurtAlertTimer = 4;
    s.assassinAlertTimer = 4;
  });
  const alert = page.getByRole('status').filter({hasText:'刺客偷袭'});
  await alert.waitFor({timeout:4000});
  const a = await alert.boundingBox();
  const panel = await page.getByRole('dialog', {name:'人物对话'}).boundingBox();
  assert(a.y >= 0 && a.y + a.height <= panel.y && panel.y+panel.height <= 390);
  console.log(JSON.stringify({alert: a, panel, viewport:[844,390]}));
  assert.match(await alert.innerText(), /孔明遇袭/);
  await page.keyboard.press('b');
  assert.equal(await page.getByRole('dialog', {name:'人物对话'}).count(),0);
  await page.setViewportSize({width:1280,height:800});
  await page.setViewportSize({ width:1440, height:900 });
  await page.evaluate(() => {
    const s = window.readGame();
    s.quests.letter = 'carried';
    s.gold = 10000;
    s.wood = 100;
    s.waveTimer = 400;
  });
  await page.keyboard.press('F3');
  await page.keyboard.down('a');
  await page.waitForFunction(() => window.readGame().hero.x <= 405);
  await page.keyboard.up('a');
  for (const [action, gold, wood, level] of [[/呈交密信/,11500,115,1],[/扩建新城至/,9700,99,2],[/关闭对话/,9700,99,2]]) {
    await page.keyboard.press('g');
    const box = await page.getByRole('button',{name:action}).boundingBox();
    const coords = () => page.evaluate(() => {
      const h = window.readGame().hero;
      return [h.x,h.y,h.targetX,h.targetY,h.attackTargetId];
    });
    const before = await coords();
    await page.mouse.dblclick(box.x+box.width/2,box.y+box.height/2,{delay:35});
    await page.waitForTimeout(120);
    assert.deepEqual(await coords(), before, String(action)+' leaked a movement command');
    assert.deepEqual(await page.evaluate(() => {
      const s = window.readGame();
      return [s.gold,s.wood,s.quests.newCityLevel,s.quests.letter,s.npcSession];
    }), [gold,wood,level,'delivered',null]);
    console.log('double click isolated',String(action),before,gold,wood,level);
    await page.waitForTimeout(400);
  }
  await page.setViewportSize({width:1280,height:800});
  await finish(true, 'rec_armor_piercer');
  await saveRetry();
  await button('再战新局').click();
  const replay = await game();
  assert.notEqual(replay.seed, restarted.seed);
  assert.equal(replay.hero, original.hero);
  assert.equal(replay.difficulty, original.difficulty);
  assert.equal(replay.gold, original.gold);
  assert.equal(replay.wood, original.wood);
  await finish(true, 'rec_qinggang');
  assert.equal(await page.evaluate(() => localStorage.getItem('jiange_bahuang_codex_v1')), null);
  await page.evaluate(() => {
    window.blockSave = false;
    for (const i of [0, 2, 1, 2]) window.retryCalls[i]();
  });
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('jiange_bahuang_codex_v1')));
  assert.equal(saved.victories, 2);
  assert.deepEqual(saved.forgedArtifacts, ['armor_piercer', 'qinggang_sword']);
  assert(saved.unlockedHeroes.includes('fazheng') && saved.unlockedHeroes.includes('zhaoyun'));
  assert.equal(await button('重试保存').count(), 0);
  await page.reload();
  await button('八荒图鉴').click();
  assert(await page.getByText('凯旋次数').isVisible());
  assert(await page.getByText('已解锁蜀汉名将（5/5）').isVisible());
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ saved, screens: ['title', 'hero_select', 'playing', 'paused', 'gameover'], errors }));
} finally {
  await browser.close();
  await server.close();
}
