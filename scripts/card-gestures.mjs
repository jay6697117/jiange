import assert from 'node:assert/strict';
import { gameBrowser } from './runtime.mjs';

await gameBrowser(async ({page,url,errors})=>{
  const button=slot=>page.locator('[data-action="mandate-'+slot+'"]');
  const snap=()=>page.evaluate(()=>{
    const s=game();
    return [s.mandateVersion,s.mandateHand.slice(),s.elixir,s.mandateCds.sky_thunder];
  });
  for (const input of ['mouse','touch','key']) {
    await page.goto(url);
    await page.getByRole('button',{name:'开始征战'}).tap();
    await page.locator('[data-opening-order=hero]').tap();
    await page.locator('[data-action=reserve-1]').tap();
    await page.waitForFunction(()=>game().enemies.some(e=>!e.isWild&&e.hp>0&&Math.hypot(e.x-game().hero.x,e.y-game().hero.y)<=620));
    await page.evaluate(()=>{ game().elixir=10; });
    if(input==='mouse') await button(1).dblclick({delay:32});
    if(input==='touch'){await button(1).tap();await button(1).tap()}
    if(input==='key'){await page.keyboard.press('x');await page.keyboard.press('x')}
    const state=await snap();
    console.log(input,state);
    assert.equal(state[0],1);
    assert.equal(state[1][1],'sky_thunder');
    assert.equal(state[3],0);
    await page.evaluate(()=>{game().elixir=10});
    await page.waitForTimeout(540);
    const next=input==='key'?[2,1]:[1,2];
    for(const slot of next)await button(slot).tap();
    const pair=await snap();
    assert.equal(pair[0],3);
    assert(pair[3]>0);
    assert(await page.evaluate(()=>game().mandateCds.wooden_ox>0));
    console.log('PASS',input,next);
  }
  assert.deepEqual(errors,[]);
},{width:390,height:844});
