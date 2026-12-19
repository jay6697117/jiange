import {gameBrowser,readControls} from './runtime.mjs';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const dir=process.argv[2]??'.audit/compact';
await mkdir(dir,{recursive:true});
await gameBrowser(async({page,url,errors})=>{
  await page.goto(url+'?autostart=1');
  await page.waitForFunction(()=>window.game()?.elapsed>0);
  await page.evaluate(()=>{
    window.game().waveTimer=300;
    const s=window.game();
    s.hero.skillCooldowns[0]=8;s.hero.skillCooldowns[3]=6;s.elixir=0;
    window.observed={};
    const observer=new MutationObserver(()=>{
      for(const b of document.querySelectorAll('button[data-action]')){
        const key=b.dataset.action;
        if(b.dataset.notice==='true'){
          window.observed[key]??={start:performance.now(),text:b.innerText};
        }else if(window.observed[key]){
          window.observed[key].duration??=performance.now()-window.observed[key].start;
        }
      }
    });
    observer.observe(document.body,{attributes:true,subtree:true,attributeFilter:['data-notice']});
  });
  for(const key of ['q','r','q','z','x','c']){
    await page.keyboard.press(key);
    await page.waitForTimeout(40);
  }
  await page.waitForTimeout(750);
  const events=await page.evaluate(()=>window.observed);
  console.log(JSON.stringify(events));
  const failures=[];
  for(const [width,height] of [[568,320],[640,360],[667,375],[812,375],[740,360],[844,390],[932,430],[1024,480],[320,568],[375,667]]){
    await page.setViewportSize({width,height});
    await page.waitForTimeout(170);
    const controls=await page.evaluate(readControls);
    const bad=controls.filter((a,i)=>!a.hit||a.clipped||a.w<43.99||a.h<43.99||controls.slice(i+1).some(b=>
      a.x<b.x+b.w-.01&&a.y<b.y+b.h-.01&&b.x<a.x+a.w-.01&&b.y<a.y+a.h-.01));
    console.log(width,height,bad.map(b=>b.name.slice(0,8)));
    if(bad.length)failures.push([width,height]);
    if(width===568||width===320||bad.length)await page.screenshot({path:dir+'/'+width+'x'+height+'.png'});
  }
  await page.setViewportSize({width:320,height:568});
  await page.evaluate(()=>{window.game().elixir=0});
  for(const key of ['z','x','c'])await page.keyboard.press(key);
  await page.waitForFunction(()=>document.querySelectorAll('.battle-cards [data-notice=true]').length===3);
  const cuts=await page.evaluate(()=>[...document.querySelectorAll('.battle-cards strong')].filter(el=>{
    const range=document.createRange();
    range.selectNodeContents(el);
    const b=el.closest('button').getBoundingClientRect();
    return [...range.getClientRects()].some(r=>r.top<b.top||r.left<b.left||r.bottom>b.bottom||r.right>b.right);
  }).map(el=>el.innerText));
  await page.screenshot({path:dir+'/short-notice.png'});
  assert.deepEqual(cuts,[]);
  await page.setViewportSize({width:568,height:320});
  await page.evaluate(()=>window.game().elixir=10);
  await page.waitForTimeout(170);
  const rec=await page.locator('[data-action=mandate-2]').boundingBox();
  await page.touchscreen.tap(rec.x+rec.width/2,rec.y+rec.height/2);
  console.log('money and recall',await page.evaluate(()=>[game().gold,game().hero.recallCd]));
  assert.deepEqual(failures,[]);
  assert.deepEqual(await page.evaluate(()=>[game().gold,game().hero.recallCd]),[1200,0]);
  assert.equal(Object.keys(events).length,5);
  for(const e of Object.values(events))assert(e.duration>=540&&e.duration<=745,JSON.stringify(e));
  assert.deepEqual(errors,[]);
},{width:360,height:740});

