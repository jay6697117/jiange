import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { gameBrowser, sizes, readControls } from './runtime.mjs';

const out = process.argv[2] || '.audit/squad';
await mkdir(out, {recursive:true});
await gameBrowser(async ({page,url,errors})=>{
  const actions=[];
  const shot = name => page.screenshot({ path:out+'/'+name+'.png',timeout:30000 });
  const role = name => page.getByRole('button', { name, exact:true });
  const count = n => page.locator('[data-bots="'+n+'"]');
  const pressed = () => page.locator('[data-bots][aria-pressed=true]').getAttribute('data-bots');
  const readSquad = () => page.evaluate(() => {
    const s = game();
    return {hero:s.hero.id,seed:s.seed,gold:s.gold,wood:s.wood,
      team:s.allies.filter(a=>a.teammate).map(a=>({name:a.name, ...a.teammate}))};
  });
  async function check(n) {
    await page.waitForFunction(() => game()?.elapsed>0 && document.body.dataset.state==='playing');
    const state=await readSquad();
    assert.equal(state.team.length,n);
    assert.equal(new Set([state.hero,...state.team.map(t=>t.heroId)]).size,n+1);
    assert.equal(new Set(state.team.map(t=>t.role)).size,n);
    assert.deepEqual([state.gold,state.wood],[750,8]);
    actions.push(state);
    return state;
  }
  for (const [width,height] of [...sizes,[320,568],[568,320]]) {
    await page.setViewportSize({width,height});
    await page.goto(url, {waitUntil:'load'});
    await count(2).waitFor();
    await page.evaluate(()=>document.fonts.ready);
    assert.equal(await pressed(),'2');
    const controls = await page.evaluate(readControls);
    for (const c of controls) assert(c.w>=44&&c.h>=44&&!c.clipped&&c.hit, JSON.stringify({width,height,c}));
    await shot('title-'+width);
    await count(3).tap();
    assert.equal(await pressed(),'3');
    await role('武将与密令').tap();
    await page.waitForFunction(()=>document.body.dataset.state==='hero_select');
    assert.equal(await pressed(),'3');
    await count(1).tap();
    await shot('select-'+width);
    await role('返回').tap();
    await page.waitForFunction(()=>document.body.dataset.state==='title');
    assert.equal(await pressed(),'1');
    await count(2).tap();
    await role('开始征战').tap();
    await check(2);
    await shot('battle-'+width);
    console.log('PASS',width,height);
  }
  await page.setViewportSize({width:390,height:844});
  for(const n of [1,2,3]){
    await page.goto(url);
    await page.waitForFunction(()=>document.body.dataset.state==='title');
    if(n!==2) await count(n).tap();
    if(n===1){
      await role('武将与密令').tap();
      await page.getByRole('button',{name:/姜维/}).first().tap();
      await role('率 姜维 出征剑阁').tap();
    }else if(n===2) await page.keyboard.press('Enter');
    else await role('开始征战').tap();
    const first=await check(n);
    if(n===1)assert.equal(first.hero,'jiangwei');
    await page.keyboard.press('p');
    await page.getByText('军务暂歇').waitFor();
    for(const t of first.team)assert((await page.locator('.squad-report').innerText()).includes(t.name));
    await shot('pause-'+n);
    await role('重新开局').tap();
    await role('确认重新开局').tap();
    const next=await check(n);
    assert.equal(next.seed,(first.seed+1)>>>0);
    assert.equal(next.hero,first.hero);
    assert(next.team.every(t=>t.damage===0&&t.kills===0));
    if(n===3) {
      await page.locator('[data-opening-order=tower]').tap();
      await page.waitForFunction(()=>game().allies.some(a=>a.teammate?.damage>0),null,{timeout:45000});
      await shot('engaged');
      await page.evaluate(()=>{
        const s=game(),e=s.enemies.find(e=>e.hp>0);
        Object.assign(e,{isWild:false,isBoss:false,policy:'stealth_assassin',x:s.kongming.x+10,y:s.kongming.y,
          hp:1e6,maxHp:1e6,range:50,atk:1e6,attackTimer:0,stunTimer:0,telegraphTimer:0,silenceTimer:10,dying:false,skillType:null});
        s.enemies=[e]; s.kongming.hp=1;
      });
      await page.waitForFunction(()=>document.body.dataset.state==='gameover');
      const text=await page.locator('.squad-report').innerText();
      for(const t of next.team) assert(text.includes(t.name));
      await shot('results');
      await page.getByRole('button',{name:/再战|卷土重来/}).tap();
      await check(n);
    }
  }
  await writeFile(out+'/runs.json',JSON.stringify(actions,null,2));
  assert.deepEqual(errors,[]);
});
