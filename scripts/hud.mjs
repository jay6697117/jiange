import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const dir = process.env.EVIDENCE_DIR || '.audit/hud';
const sizes = [[360, 740], [390, 844], [844, 390], [1100, 600], [1280, 720], [1440, 900]];
const server = await createServer({
  server: { host: '127.0.0.1', port: 0, hmr: false },
  plugins: [{
    name: 'hud-snapshot',
    enforce: 'pre',
    transform(code, id) {
      if (id.endsWith('/src/App.tsx')) {
        return code.replace('const stateRef = useRef<GameState | null>(null);', m => m + '(window as any).battle = () => stateRef.current;');
      }
    }
  }]
});
await mkdir(dir, { recursive: true });
await server.listen();
const reports = [];
const errors = [];
let browser;

async function inspectHud(page, phase) {
  const result = await page.evaluate(async () => {
    const { getViewport } = await import('/src/game/viewport.ts');
    const view = getViewport(innerWidth, innerHeight, window.battle().wave);
    const visible = selector => [...document.querySelectorAll(selector)].filter(el => el.getBoundingClientRect().width > 0);
    const controls = visible('.battle-hud button').map(b => {
      const { left, top, right, bottom, width, height } = b.getBoundingClientRect();
      const center = document.elementFromPoint(left + width / 2, top + height / 2);
      const name = b.getAttribute('aria-label') || b.innerText;
      const range = document.createRange();
      const walker = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
      const clipped = [];
      while (walker.nextNode()) {
        range.selectNodeContents(walker.currentNode);
        for (const r of range.getClientRects()) {
          if (r.left < left || r.top < top || r.right > right || r.bottom > bottom) clipped.push(walker.currentNode.textContent);
        }
      }
      return { name, left, top, right, bottom, width, height, clipped, accessible: b.contains(center) };
    });
    const covered = visible('.command-bar, .command-dock > *').filter(el => {
      const r = el.getBoundingClientRect();
      return r.left < view.x + view.width && r.right > view.x && r.top < view.y + view.height && r.bottom > view.y;
    }).map(el => el.className);
    return { view, controls, covered };
  });
  reports.push({ phase, ...result });
  assert.deepEqual(result.covered, [], 'HUD intersects the playable area');
  for (const [index, b] of result.controls.entries()) {
    const { width, height } = page.viewportSize();
    assert(b.left >= 0 && b.top >= 0 && b.right <= width && b.bottom <= height, JSON.stringify(b));
    assert(b.accessible && b.width >= 44 && b.height >= 44, JSON.stringify(b));
    assert.deepEqual(b.clipped, [], JSON.stringify(b));
    for (const other of result.controls.slice(index + 1)) {
      assert(b.left >= other.right || b.right <= other.left || b.top >= other.bottom || b.bottom <= other.top,
        'Overlapping controls ' + b.name + ' / ' + other.name);
    }
  }
  return result.view;
}

try {
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const p = await browser.newPage({ isMobile: true, hasTouch: true, deviceScaleFactor: 1, locale: 'zh-CN' });
  p.setDefaultTimeout(6000);
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  p.on('requestfailed', r => errors.push([r.url(), r.failure()?.errorText]));
  p.on('response', r => { if (r.status() >= 400) errors.push([r.url(), r.status()]); });
  const button = name => p.getByRole('button', { name, exact: typeof name === 'string' });
  const action = name => p.locator('[data-action="' + name + '"]');
  const elapsed = () => p.evaluate(() => window.battle().elapsed);
  for (const [width, height] of sizes) {
    const shot = async name => {
      await p.evaluate(() => Promise.all([...document.images].map(i => i.decode())));
      await p.screenshot({ path: dir + '/' + width + '-' + name + '.png', timeout: 30000 });
    };
    await p.setViewportSize({ width, height });
    await p.goto(server.resolvedUrls.local[0], { waitUntil: 'domcontentloaded' });
    await button('开始征战').waitFor();
    await shot('title');
    await button('武将与密令').tap();
    await button('关闭点将台').waitFor();
    await shot('roster');
    await button(/关平/).first().tap();
    await button(/率 关平 出征剑阁/).tap();
    await p.waitForFunction(() => window.battle()?.elapsed > 0.1);
    await shot('hud');
    const view = await inspectHud(p, 'start-' + width);
    for (const label of ['地图与任务', '背包与道具', '暂停游戏', '重新开始', '[F] 铸造军需', /提前宣战/]) {
      assert.notEqual(await button(label).getAttribute('data-guard-click'), null, String(label));
    }
    await action('skill-1').tap();
    await p.waitForFunction(() => window.battle().hero.skillCooldowns[1] > 0);
    await inspectHud(p, 'cooldown-' + width);
    await action('skill-1').tap();
    assert.match(await action('skill-1').innerText(), /冷却/);
    await inspectHud(p, 'blocked-' + width);
    await action('mandate-2').tap();
    await p.waitForFunction(() => window.battle().gold === 1200);
    await action('mandate-0').tap();
    assert.match(await action('mandate-0').innerText(), /不足/);
    await inspectHud(p, 'cost-' + width);
    await button('只移动').tap();
    assert.equal(await button('只移动').getAttribute('aria-pressed'), 'true');
    await p.touchscreen.tap(view.x + view.width / 2, view.y + view.height * .22);
    await p.waitForFunction(() => window.battle().hero.y < 1200);
    assert.equal(await button('只移动').getAttribute('aria-pressed'), 'false');
    await button('背包与道具').tap();
    await button('关闭背包与道具').waitFor();
    const bagTime = await elapsed();
    await shot('bag');
    await button(/主战包/).tap();
    assert.equal(await p.evaluate(() => window.battle().hero.activeBag), 1);
    assert.equal(await elapsed(), bagTime);
    await button('关闭背包与道具').tap();
    await button('[F] 铸造军需').tap();
    await button('城防与兵书').waitFor();
    const shopTime = await elapsed();
    await button('城防与兵书').tap();
    await shot('shop');
    assert.equal(await elapsed(), shopTime);
    await button('关闭铁匠铺').tap();
    await button('地图与任务').tap();
    await button('关闭地图与任务').waitFor();
    const mapTime = await elapsed();
    await shot('map');
    assert.equal(await elapsed(), mapTime);
    await button(/传送至西翼猎户村/).tap();
    const talk = button(/G.*村长/);
    await talk.waitFor();
    assert.notEqual(await talk.getAttribute('data-guard-click'), null);
    await talk.tap();
    const chief = p.getByRole('dialog', { name: '人物对话' });
    await chief.waitFor();
    const villageTime = await elapsed();
    const rect = await chief.boundingBox();
    assert(rect.x >= view.x + view.width || rect.y >= view.y + view.height, 'Quiz covers the battlefield');
    await shot('village');
    await p.waitForFunction(t => window.battle().elapsed > t + .12, villageTime);
    await button(/^A\./).tap();
    await p.getByText('三国智谋问答（1/3）').waitFor();
    await button('关闭对话').tap();
    await button('回城救援 [B]').tap();
    await p.waitForFunction(() => window.battle().hero.x === 1200);
    await button('重新开始').tap();
    await button('确认重新开局').tap();
    await p.waitForFunction(() => window.battle().gold === 750);
    assert.equal(await p.evaluate(() => window.battle().quests.quizAnswered), 0);
    await button(/提前宣战/).tap();
    await button(/提前宣战/).waitFor({ state: 'hidden' });
    console.log(width, height, view.layout, 'PASS');
  }
  assert.deepEqual(errors, []);
} finally {
  await writeFile(dir + '/report.json', JSON.stringify({ reports, errors }, null, 2));
  const closing = browser?.close();
  server.httpServer?.closeAllConnections();
  await Promise.all([closing,server.close()]);
}
