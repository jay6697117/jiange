import {gameBrowser} from './runtime.mjs';
import assert from 'node:assert/strict';
import {getCamera,getViewport,project} from '../src/game/viewport.ts';
await gameBrowser(async ({page,url,errors})=>{
  page.setDefaultTimeout(5000);
  await page.setViewportSize({width:1024,height:720});
  await page.goto(url+'?autostart=1',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.game()?.elapsed>0);
  await page.keyboard.press('F1');
  const values=()=>page.evaluate(()=> {
    const s=window.game();
    return [s.gold,s.wood,s.quests.quizAnswered,s.quests.letter,s.quests.newCityLevel,s.hero.x,s.hero.y];
  });
  const before=await values();
  const doubleNpc = async (x,y) => {
    const c=await page.evaluate(()=> {
      const {cameraX,cameraY,cameraTrauma,elapsed,wave}=window.game();
      return {cameraX,cameraY,cameraTrauma,elapsed,wave};
    });
    const point=project(getCamera(c,1024,720),x,y);
    await page.mouse.dblclick(point.x,point.y,{delay:30});
  };
  await doubleNpc(340,340);
  await page.getByRole('dialog',{name:'人物对话'}).waitFor();
  assert.deepEqual(await values(),before);
  console.log('PASS village double-click, unchanged:',before);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(520);
  const interact = page.getByRole('button',{name:/G.*村长/});
  await interact.dblclick();
  await page.getByRole('dialog',{name:'人物对话'}).waitFor();
  assert.deepEqual(await values(),before);
  await page.waitForTimeout(520);
  const wrong = page.getByRole('button',{name:/^C\./});
  await wrong.dblclick();
  assert.equal((await values())[2],1);
  assert.match(await page.getByRole('dialog',{name:'人物对话'}).innerText(),/回答错误。正确答案：[^。]+。.+/);
  console.log('PASS HUD double-click and intentional answer', await values());
  await page.keyboard.press('Escape');
  await page.keyboard.press('F3');
  await page.evaluate(()=>{
    const s=window.game();
    s.hero.x=385;s.hero.y=1300;s.cameraX=385;s.cameraY=1300;
    s.quests.letter='carried';s.gold=10000;s.wood=100;
  });
  const beforeCity=await values();
  await doubleNpc(340,1260);
  await page.getByRole('dialog',{name:'人物对话'}).waitFor();
  assert.deepEqual(await values(),beforeCity);
  console.log('PASS city double-click',beforeCity);
  await page.keyboard.press('Escape');
  await page.evaluate(()=>{
    const s=window.game();
    s.hero.x=340;s.hero.y=1185;s.cameraX=340;s.cameraY=1185;
    s.quests.letter='delivered';s.quests.newCityOpened=true;s.quests.newCityLevel=1;
  });
  await page.keyboard.press('g');
  const money = page.getByRole('button',{name:/扩建新城至/});
  const rect = await money.boundingBox();
  const x=Math.max(486,rect.x+rect.width/2);
  const y=rect.y+rect.height/2;
  assert(x<=rect.x+rect.width-2);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(520);
  // Align the NPC with a paid action so the second press would purchase it without protection.
  const view=getViewport(1024,720,1);
  await page.evaluate(({x,y,view})=>{
    const s=window.game();
    s.cameraX=340+(view.x+view.width/2-x)/view.scale;
    s.cameraY=1260+(view.y+view.height/2-y)/view.scale;
    s.hitstop=3;
  },{x,y,view});
  await page.waitForTimeout(50);
  const beforePaid=await values();
  await page.mouse.dblclick(x,y,{delay:35});
  await money.waitFor();
  assert.deepEqual(await values(),beforePaid);
  console.log('PASS paid action protected at',x,y,beforePaid);
  await page.waitForTimeout(520);
  await money.click();
  assert.deepEqual((await values()).slice(0,5),[8200,84,1,'delivered',2]);
  console.log('PASS deliberate purchase after delay');
  assert.deepEqual(errors,[]);
});
