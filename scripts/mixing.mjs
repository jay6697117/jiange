import assert from 'node:assert/strict';
import {gameBrowser} from './runtime.mjs';

await gameBrowser(async({page,url,errors})=>{
  await page.goto(url+'?autostart=1');
  await page.waitForFunction(()=>window.game()?.elapsed>0);
  const frames=n=>page.evaluate(async n=>{while(n--)await new Promise(requestAnimationFrame)},n);
  const y=()=>page.evaluate(()=>window.game().hero.y);
  const failures=[];
  const move=page.locator('[data-move-only]');
  const skill=page.locator('[data-action=skill-0]');
  const card=page.locator('[data-action=mandate-0]');
  for(const pointer of ['click','tap']){
    for(const [name,button] of [['skill',skill],['mandate',card],['moveOnly',move]]){
      await page.evaluate(()=>{
        const s=window.game();
        document.activeElement.blur();
        s.waveTimer=120;s.elixir=10;
        s.mandateHand=['xuanwu_taunt','fire_barrels','wooden_ox'];
        s.mandateCds.xuanwu_taunt=0;
        s.hero.y=s.cameraY=1210;
        s.hero.skillCooldowns[0]=0;
        s.hero.mp=s.hero.derived.maxMp;
      });
      const before=await y();
      await page.keyboard.down('w');
      await frames(3);
      assert(await y()<before);
      await button[pointer]();
      if(name==='moveOnly')await button[pointer]();
      const at=await y();
      await frames(10);
      await page.keyboard.up('w');
      const after=await y();
      const focus=await page.evaluate(()=>document.activeElement.tagName);
      console.log(name,pointer,at,after,focus);
      if(!(after<at&&focus==='BODY'))failures.push(pointer+' '+name);
      if(name==='skill')assert(await page.evaluate(()=>window.game().hero.skillCooldowns[0]>0));
      if(name==='mandate')assert(await page.evaluate(()=>window.game().mandateHand[0]!=='xuanwu_taunt'));
      if(name==='moveOnly'){
        assert.equal(await move.getAttribute('aria-pressed'),'false');
        await page.keyboard.down('s');await frames(4);await page.keyboard.up('s');
        if(!(await y()>after))failures.push('key after '+pointer);
      }
    }
  }
  await page.keyboard.down('w');
  await frames(2);
  await move.focus();
  await frames(2);
  const stopped=await y();
  await frames(5);
  await page.keyboard.up('w');
  if(await y()!==stopped)failures.push('keyboard focus does not clear movement');
  await page.keyboard.press('Enter');
  assert.equal(await move.getAttribute('aria-pressed'),'true');
  assert.equal(await page.evaluate(()=>document.activeElement.tagName),'BUTTON');
  await page.keyboard.press('Space');
  assert.equal(await move.getAttribute('aria-pressed'),'false');
  await page.evaluate(()=>{
    document.activeElement.blur();
    const s=window.game();
    s.hero.y=s.cameraY=1210;
    s.hero.skillCooldowns[0]=0;
    s.hero.mp=s.hero.derived.maxMp;
    s.elixir=10;
    s.mandateHand=['xuanwu_taunt','fire_barrels','wooden_ox'];
    s.mandateCds.xuanwu_taunt=0;
    window.actions=[];
    document.addEventListener('click',e=>window.actions.push(e.target.closest('[data-action]')?.dataset.action),true);
  });
  const cdp=await page.context().newCDPSession(page);
  const touch=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
  const start={x:195,y:360,id:1}, drag={x:195,y:316,id:1};
  await touch('touchStart',start);
  await touch('touchMove',drag);
  await frames(4);
  for(const [name,button] of [['skill-0',skill],['mandate-0',card]]){
    const b=await button.boundingBox();
    const second={x:b.x+b.width/2,y:b.y+b.height/2,id:2};
    const at=await y();
    await touch('touchStart',drag,second);
    await touch('touchEnd',second);
    await frames(4);
    const after=await y();
    const actions=await page.evaluate(()=>window.actions);
    console.log('drag',name,at,after,actions);
    if(actions.filter(a=>a===name).length!==1||after>=at)failures.push(name+' while dragging');
  }
  const rect=await skill.boundingBox();
  const stray={x:rect.x+10,y:rect.y+10,id:3};
  await touch('touchStart',drag,stray);
  await touch('touchMove',drag,{...stray,x:stray.x+20});
  await touch('touchEnd',stray);
  await touch('touchEnd');
  await frames(4);
  assert.deepEqual(await page.evaluate(()=>window.actions),['skill-0','mandate-0']);
  const hero=await page.evaluate(()=>[window.game().hero.skillCooldowns[0],window.game().mandateHand[0]]);
  if(!hero[0]||hero[1]==='xuanwu_taunt')failures.push('action not applied');
  await page.keyboard.press('F1');
  await page.keyboard.press('g');
  await page.getByRole('button',{name:'玄武开眼'}).click();
  await page.keyboard.press('b');
  await frames(4);
  if(await page.evaluate(()=>window.game().hero.x)!==1200)failures.push('recall while in the quiz');

  assert.deepEqual(errors,[]);
  assert.deepEqual(failures,[]);
},{width:390,height:844});

