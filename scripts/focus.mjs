import {createServer} from 'vite';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const server=await createServer({server:{host:'127.0.0.1',port:0,hmr:false},plugins:[{name:'isolate-ref',enforce:'pre',transform(code,id){
 if(id.endsWith('/src/App.tsx'))return code.replace('const stateRef = useRef<GameState | null>(null);',m=>m+'(window as any).game = () => stateRef.current;');
}}]});
await server.listen();
let b;
try {
  b=await chromium.launch({channel:'chrome',headless:true});
  const p=await b.newPage({viewport:{width:1440,height:900}});
  p.setDefaultTimeout(5000);
  p.on('pageerror',e=>{throw e});
  const button=name=>p.getByRole('button',{name,exact:true});
  const screen=async expected=>assert.equal(await p.locator('body').getAttribute('data-state'),expected);
  const k=p.keyboard;
  const hold=async key=>{ for(let i=0;i<4;i++) await k.down(key); await k.up(key); };
  const focusPress=async(name,key)=>{await button(name).focus();await hold(key)};
  await p.goto(server.resolvedUrls.local[0],{waitUntil:'domcontentloaded'});
  for(const key of ['Enter','Space']){
    await focusPress('八荒图鉴',key);
    await button('关闭图鉴').waitFor();
    await screen('title');
    await p.evaluate(()=>document.activeElement.blur());
    await hold(key);await button('关闭图鉴').waitFor();
    await focusPress('关闭图鉴',key);await screen('title');
    await focusPress('武将与密令',key);await screen('hero_select');
    await p.locator('input').fill('qwerty');await hold(key);await screen('hero_select');
    await focusPress('关闭点将台',key);await screen('title');
    console.log('PASS',key,'held on codex open/close, body with codex, selection, input, selection close');
  }
  await p.evaluate(()=>document.activeElement.blur());
  await hold('Space');await screen('playing');
  await p.waitForFunction(()=>window.game().elapsed>0);
  const get=()=>p.evaluate(()=>{
    const s=window.game();
    return {seed:s.seed,wave:s.wave,elapsed:s.elapsed,remaining:s.waveTimer,kills:s.kills,gold:s.gold,wood:s.wood,hero:s.hero.hp,mp:s.hero.mp,bag:s.hero.activeBag,hand:s.mandateHand,energy:s.elixir,k:s.kongming.hp,shield:s.kongming.shield,rng:s.rngState,skill:s.hero.skillCooldowns,bagContents:s.hero.bags,skillItems:s.hero.consumableCds,position:[s.hero.x,s.hero.y],records:localStorage.getItem('jiange_bahuang_codex_v1')};
  });
  await p.evaluate(()=>{const s=window.game();s.hero.hp=111;s.kongming.hp=321;s.kongming.shield=10;s.kills=42;s.gold=12345;s.wood=65;s.waveTimer=600;});
  await hold('p');await screen('paused');
  const frozen=await get();
  assert.equal(frozen.k,321);assert.equal(frozen.gold,12345);
  for(const action of ['重新开局','返回主界面']) {
    for (const cancel of ['Escape','Enter','Space']) {
      await focusPress(action,'Enter');
      assert(await button('继续本局').isVisible());
      for(const key of ['q','w','e','r','4','p','b','f','g','1','2','3','z','x','c','a','s','d','F1','F2','F3','F4','Tab']) await hold(key);
      assert.deepEqual(await get(),frozen);
      await button('继续本局').focus();await hold(cancel);
      await screen('paused');assert.equal(await p.getByRole('dialog').count(),0);
      assert.deepEqual(await get(),frozen);
      console.log('PASS',action,cancel,'23 keys * 4 incl OS auto-repeat; exact injured state frozen and restored');
    }
  }
  await focusPress('继续征战','Enter');
  await screen('playing');await p.waitForFunction(t=>window.game().elapsed>t,frozen.elapsed);
  const x=await get();assert.equal(x.gold,12345);assert.equal(x.kills,42);assert.equal(x.seed,frozen.seed);
  assert.equal(x.records,null);
  console.log('PASS resume',JSON.stringify(x));
  await p.reload({waitUntil:'domcontentloaded'});await button('开始征战').waitFor();
  await p.evaluate(()=>document.activeElement.blur());await hold('Enter');await screen('playing');
  console.log('PASS Enter start from body');
}finally{await b?.close();await server.close()}
