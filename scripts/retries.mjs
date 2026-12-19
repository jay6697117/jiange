// Isolated browser acceptance test. Vite injects state access only into this server's response.
import { createServer } from 'vite';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cacheDir = await mkdtemp(path.join(tmpdir(), 'jiange-retries-'));

const server = await createServer({ root, cacheDir, server: { host: '127.0.0.1', port: 0, hmr: false }, plugins: [{
  name: 'retry-test-state-access', enforce: 'pre', transform(code, id) {
    if (!id.endsWith('/src/App.tsx')) return;
    const needle = 'const stateRef = useRef<GameState | null>(null);';
    assert(code.includes(needle), 'App state injection point changed');
    return code.replace(needle, `${needle}\n  (window as any).__retryStateRef = stateRef;`);
  }
}] });
let browser;
try {
  await server.listen();
  const address = server.httpServer.address();
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(`http://127.0.0.1:${address.port}/`);
  await page.getByRole('button', {name: /武将与密令/}).click();
  await page.getByRole('button', {name: /姜维/}).first().click();
  await page.locator('#imperial-cipher').fill('beidiwang');
  await page.getByRole('button', {name: '验令'}).click();
  await page.getByText('军饷已生效').waitFor();
  await page.getByRole('button', {name: /率 姜维 出征剑阁/}).click();
  await page.waitForFunction(() => document.body.dataset.state === 'playing');
  const snap = () => page.evaluate(() => {
    const s = window.__retryStateRef.current;
    return {seed:s.seed, hero:s.hero.id, difficulty:s.difficulty, x:s.hero.x, y:s.hero.y, gold:s.gold, wood:s.wood, wave:s.wave, outcome:s.outcome, summary:s.summary, hp:s.kongming.hp, shield:s.kongming.shield, elapsed:s.elapsed, codex:JSON.parse(localStorage.getItem('jiange_bahuang_codex_v1') || '{}')};
  });
  const first = await snap();
  assert.equal(first.hero, 'jiangwei'); assert.equal(first.difficulty, 'standard');
  assert.equal(first.gold, 1750); assert.equal(first.wood, 18);
  const latencies = [], seeds = new Set([first.seed]);
  for (let i = 0; i < 20; i++) {
    await page.evaluate(() => {
      const s = window.__retryStateRef.current;
      const e = s.enemies[0];
      if (!e) throw Error('No enemy available for lethal fixture');
      Object.assign(e, {name:'暗影刺客', isWild:false, isBoss:false, policy:'stealth_assassin', x:s.kongming.x+10, y:s.kongming.y, range:50, atk:100000, attackTimer:0, stunTimer:0, telegraphTimer:0, silenceTimer:10, dying:false, skillType:null});
      s.enemies = [e]; s.towers.forEach(t => t.attackTimer = 100); s.allies = [];
      s.kongming.shield = 0; s.kongming.invulnTimer = 0; s.kongming.hp = 1;
    });
    await page.getByRole('heading', {name:/剑阁失守/}).waitFor({timeout:5000});
    await page.getByText(/刺客切后排/).waitFor({timeout:2000});
    const dead = await snap();
    assert.equal(dead.outcome, 'defeat'); assert.equal(dead.hp, 0); assert.equal(dead.summary.outcome,'defeat');
    assert.equal(dead.summary.heroId,'jiangwei'); assert.equal(dead.summary.difficulty,'standard');
    assert(dead.codex.bestScore >= dead.summary.score && dead.codex.bestWave >= dead.summary.waveReached);
    const start = Date.now();
    await page.getByRole('button', {name:'卷土重来'}).click();
    await page.waitForFunction(seed => document.body.dataset.state === 'playing' && window.__retryStateRef.current?.seed !== seed, dead.seed, {timeout:1000, polling:10});
    const fresh = await snap();
    assert.equal(fresh.outcome,'playing'); assert.equal(fresh.hero,'jiangwei'); assert.equal(fresh.difficulty,'standard');
    assert.equal(fresh.gold,1750); assert.equal(fresh.wood,18); assert.equal(fresh.wave,1); assert(fresh.hp > 0); assert.equal(fresh.summary,null);
    assert.deepEqual(fresh.codex, dead.codex); seeds.add(fresh.seed);
    await page.keyboard.down('KeyD');
    await page.waitForFunction(({x,y}) => { const h=window.__retryStateRef.current.hero; return Math.hypot(h.x-x,h.y-y)>1; }, fresh, {timeout:Math.max(1,1000-(Date.now()-start)), polling:10});
    latencies.push(Date.now()-start);
    await page.keyboard.up('KeyD');
    console.log(`retry ${i+1}/20 seed=${fresh.seed} movement_ms=${latencies.at(-1)} score=${dead.summary.score}`);
  }
  assert.equal(seeds.size,21,'Every run should use a fresh seed');
  // Clear the final mainline wave via its real wave state machine, never writing outcome.
  await page.evaluate(() => {
    const s=window.__retryStateRef.current;
    s.wave=s.totalWaves; s.waveState='fighting'; s.spawnQueue=[];
    s.enemies=s.enemies.filter(e=>e.isWild);
  });
  await page.getByRole('heading',{name:/剑阁凯旋/}).waitFor({timeout:5000});
  const won=await snap();
  assert.equal(won.outcome,'victory'); assert.equal(won.summary.outcome,'victory');
  assert.equal(won.summary.waveReached,won.summary.totalWaves); assert.equal(won.codex.victories,1);
  assert(won.codex.clearedDifficulties.includes('standard'));
  const victoryStart=Date.now();
  await page.getByRole('button',{name:'再战新局'}).click();
  await page.waitForFunction(() => document.body.dataset.state === 'playing');
  const again=await snap();
  assert.equal(again.outcome,'playing'); assert.equal(again.hero,'jiangwei'); assert.equal(again.difficulty,'standard');
  assert.equal(again.wave,1); assert.equal(again.gold,1750); assert.deepEqual(again.codex,won.codex);
  assert.notEqual(again.seed,won.seed);
  await page.keyboard.down('KeyD');
  await page.waitForFunction(({x,y}) => { const h=window.__retryStateRef.current.hero; return Math.hypot(h.x-x,h.y-y)>1; }, again, {timeout:Math.max(1,1000-(Date.now()-victoryStart)), polling:10});
  await page.keyboard.up('KeyD');
  assert.deepEqual(errors,[],'Browser page errors');
  latencies.sort((a,b)=>a-b);
  console.log(`PASS 20 defeat retries p95=${latencies[Math.ceil(latencies.length*0.95)-1]}ms max=${latencies.at(-1)}ms unique_seeds=${seeds.size}`);
  console.log(`PASS final-wave victory fixture and retry; victories=${again.codex.victories}; fresh_seed=${again.seed}`);
} catch (error) {
  console.error('FAIL', error.stack || error); process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  await server.close();
  await rm(cacheDir, {recursive:true, force:true});
}
