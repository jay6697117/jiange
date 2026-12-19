// Production replay with real keyboard, mouse and CDP touch input between controlled frames.
import {gameBrowser} from './runtime.mjs';
import {createGameState,stepSimulation} from '../src/engine/simulation.ts';
import {beginTelegraph} from '../src/engine/telegraph.ts';
import {getCamera,project} from '../src/game/viewport.ts';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';

const out=process.argv[2]||'.audit/s2/overlap';
await mkdir(out,{recursive:true});
const idle={up:false,down:false,left:false,right:false,mouseWorldX:0,mouseWorldY:0};
const records=[];
await gameBrowser(async({page,url,errors,context})=>{
  const cdp=await context.newCDPSession(page);
  const touch=(type,points=[])=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points});
  await page.goto(url+'?autostart=1');
  await page.waitForFunction(()=>window.game()?.elapsed>0);
  await page.evaluate(async()=>{
    await document.fonts.ready;
    const callbacks=new Map();
    let id=100000;
    let t=performance.now();
    const fill=CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText=function(...args){
      if(args[1]===13.5 && args[2]===13 && args[3]===20)window.labels.push(Number(args[0]));
      return fill.apply(this,args);
    };
    window.labels=[];
    window.requestAnimationFrame=fn=>{callbacks.set(++id,fn);return id};
    window.cancelAnimationFrame=n=>callbacks.delete(n);
    window.advanceGame=()=>{
      const next=Array.from(callbacks.values());
      callbacks.clear();
      window.labels=[];
      t+=1000/60;
      for(const fn of next)fn(t);
      const s=window.game();
      return {t,callbacks:next.length,elapsed:s.elapsed,labels:window.labels,active:s.enemies.filter(e=>!e.dying && e.telegraphTimer>0).map(e=>e.telegraphNumber),
        x:s.hero.x,y:s.hero.y,hp:s.hero.hp};
    };
    for(let i=0;i<150&&!callbacks.size;i++)await new Promise(resolve=>setTimeout(resolve,10));
    t=performance.now();
    window.advanceGame();
  });
  for (const wave of [15,18]) for (const mode of ['key','touch','mouse','stay']){
    const s=createGameState({heroId:'guanping',difficulty:'hell',seed:1});
    s.wave=wave;
    s.waveState='spawning';
    s.towers=[];s.enemies=[];
    s.spawnQueue=[{kind:'boss_epic',isBoss:true,delay:0},{kind:'cavalry_charger',delay:0}];
    for(let n=0;n<2;n++)stepSimulation(s,idle,1/60);
    Object.assign(s.hero,{x:1200,y:1210,attackTimer:99,targetX:null,targetY:null});
    Object.assign(s.kongming,{attackTimer:99,invulnTimer:99});
    for(const e of s.enemies)Object.assign(e,{speed:0,attackTimer:99,skillTimer:99});
    s.cameraX=1200;s.cameraY=1210;
    beginTelegraph(s,s.enemies[0],{kind:'circle',x:1200,y:1210,radius:wave===15?150:195});
    await page.evaluate(s=>{s.combatFeedback.pendingContacts=new Map();Object.assign(window.game(),s)},s);
    const camera=getCamera(s,390,844);
    const start=project(camera,s.hero.x,s.hero.y);
    const delay=wave===15?13:32;
    const frames=[];
    for(let n=0;n<110;n++){
      if(n===delay){
        beginTelegraph(s,s.enemies[1],{kind:'line',x:1200,y:1360,radius:75});
        await page.evaluate(e=>Object.assign(window.game().enemies[1],e),s.enemies[1]);
      }
      if(n===18){
        if(mode==='key')await page.keyboard.down('w');
        if(mode==='touch'){
          await touch('touchStart',[{...start,id:5}]);
          await touch('touchMove',[{x:start.x+1,y:start.y-55,id:5}]);
        }
        if(mode==='mouse'){
          const target=project(camera,s.hero.x,s.hero.y-(wave===15?188:233));
          await page.mouse.click(target.x,target.y,{button:'right'});
        }
      }
      const f=await page.evaluate(()=>window.advanceGame());
      if(n>=delay&&n<=delay+1)assert.equal(f.labels.length,2);
      if(n===delay+1 && mode==='touch')await page.screenshot({path:out+'/'+wave+'.png',timeout:12000});
      frames.push(f);
      if(n>delay&&!f.active.length)break;
    }
    if(mode==='touch')await touch('touchEnd');
    if(mode==='key')await page.keyboard.up('w');
    const last=frames.at(-1);
    console.log(wave,mode,frames.length,last.x,last.y,last.hp,s.hero.hp);
    assert.equal(last.active.length,0);
    assert.equal(last.hp===s.hero.hp,mode!=='stay');
    records.push({wave,mode,frames});
  }
  // The boss now starts its own cast. A second, fixed cavalry threat recreates the
  // attack overlap. Inputs go through the production handlers, not movement helpers.
  for (const wave of [3,6,8,11,15,18]) for (const mode of ['key','touch','mouse','stay']) {
    const s=createGameState({heroId:'guanping',difficulty:'standard',seed:1});
    s.wave=wave;
    s.waveState='spawning';
    s.towers=[];s.enemies=[];
    s.spawnQueue=[{kind:'boss_epic',isBoss:true,delay:0},{kind:'cavalry_charger',delay:0}];
    for(let n=0;n<2;n++)stepSimulation(s,idle,1/60);
    const [boss,rider]=s.enemies;
    assert(boss.isBoss&&rider.policy==='cavalry_charger');
    Object.assign(s.hero,{x:1200,y:1210,attackTimer:99,targetX:null,targetY:null,silenceTimer:0});
    Object.assign(s.kongming,{x:650,y:1450,attackTimer:99,invulnTimer:99});
    for(const e of s.enemies)Object.assign(e,{speed:0,attackTimer:99,skillTimer:99,x:1200,y:1320});
    Object.assign(boss,{skillTimer:0,y:wave===3?1210:1320});
    s.cameraX=1200;s.cameraY=1210;
    await page.evaluate(s=>{
      s.combatFeedback.pendingContacts=new Map();
      Object.assign(window.game(),s);
    },s);
    const frames=[], delay=wave===18?32:13;
    const start=project(getCamera(s,390,844),1200,1210);
    const stages=new Set(),castIds=new Set();
    let secondClick=false,peak=0,hits=0,prior=s.hero.hp;
    for(let n=0;n<260;n++) {
      if(n===delay){
        s.nextCastId=100;
        beginTelegraph(s,rider,{kind:'line',x:1200,y:1360,radius:75});
        rider.telegraphNumber=2;
        await page.evaluate(e=>Object.assign(window.game().enemies[1],e),rider);
      }
      if(n===19){
        if(mode==='key')await page.keyboard.down('w');
        if(mode==='touch'){
          await touch('touchStart',[{...start,id:5}]);
          await touch('touchMove',[{x:start.x+1,y:start.y-55,id:5}]);
        }
        if(mode==='mouse'){
          const target=project(getCamera(s,390,844),1200,1210-(wave===18?233:192));
          await page.mouse.click(target.x,target.y,{button:'right'});
        }
      }
      const f=await page.evaluate(()=>{
        const frame=window.advanceGame(),s=window.game(),e=s.enemies[0];
        const losses=s.lastTelegraphHits.filter(hit=>hit.elapsed===s.elapsed&&hit.targetId===s.hero.id);
        return {...frame,stage:e.bossCast?.stage,gap:e.bossCast?.gap,cast:e.castId,losses,
          tx:e.telegraphX,ty:e.telegraphY,kind:e.telegraphKind,silence:s.hero.silenceTimer,
          cameraX:s.cameraX,cameraY:s.cameraY,cameraTrauma:s.cameraTrauma,wave:s.wave};
      });
      frames.push(f);
      const id=wave+'/'+mode+'/'+n;
      assert.deepEqual(f.labels.toSorted(),f.active.toSorted(),id);
      if(f.stage&&f.gap===0){
        stages.add(f.stage);
        castIds.add(f.cast);
        if(wave===6&&f.stage===2&&mode==='mouse'&&!secondClick){
          assert(f.ty<1050,id);
          const target=project(getCamera(f,390,844),1200,f.ty-192);
          await page.mouse.click(target.x,target.y,{button:'right'});
          secondClick=true;
        }
        if(wave===11)assert.equal(f.kind,'capsule');
        if(wave===18&&f.stage===2)assert.equal(f.kind,'ring');
      }
      if(f.hp<prior){
        hits++;
        assert.equal(f.losses.length,1,id);
        assert.equal(f.losses[0].castId,f.cast,id);
        assert.equal(f.losses[0].sourceId,boss.id,id);
        assert.equal(f.losses[0].stage,hits,id);
        assert(Math.abs(prior-f.hp-f.losses[0].hpDamage)<1,id);
      }
      prior=f.hp;
      peak=Math.max(peak,f.labels.length);
      if(mode==='touch'&&(n===delay+1||f.stage===2&&f.gap===0&&(frames.at(-2)?.gap>0||frames.at(-2)?.stage!==2)))
        await page.screenshot({path:out+'/cast-'+wave+'-'+n+'.png'});
      if(n>delay&&!f.stage&&!f.active.length)break;
    }
    if(mode==='touch')await touch('touchEnd');
    if(mode==='key')await page.keyboard.up('w');
    const end=frames.at(-1),expected=wave===8?3:[6,18].includes(wave)?2:1;
    console.log('live',wave,mode,frames.length,end.y,hits,peak,stages.size);
    await writeFile(out+'/live-'+wave+'-'+mode+'.json',JSON.stringify(frames));
    assert(!end.stage&&!end.active.length);
    assert.equal(peak,2);
    assert.equal(stages.size,expected);
    assert.equal(castIds.size,1);
    assert.equal(hits,mode==='stay'?(wave===18?1:expected):0);
    if(wave===15)assert.equal(frames.some(f=>f.silence>0),mode==='stay');
    if(wave===15 && mode==='stay') {
      const mana=await page.evaluate(()=>{
        const s=window.game();
        s.hero.bags[1][2]='sun_moon_wheel';
        return s.hero.mp;
      });
      await page.keyboard.press('q');
      assert.deepEqual(await page.evaluate(()=>[game().hero.mp,game().hero.skillCooldowns[0]]),[mana,0]);
      await page.keyboard.press('v');
      assert.deepEqual(await page.evaluate(()=>[game().hero.silenceTimer,game().hero.consumableCds.sun_moon_wheel]),[0,22]);
      await page.keyboard.press('q');
      assert(await page.evaluate(()=>game().hero.skillCooldowns[0]>0));
    }
    if([6,8,18].includes(wave) && mode==='stay'){
      const result=await page.evaluate(s=>{
        s.combatFeedback.pendingContacts=new Map();
        s.mandateHand[0]='sky_thunder';
        s.elixir=10;
        const g=window.game();
        Object.assign(g,s);
        for(let i=0;i<90;i++){
          const f=window.advanceGame();
          if(g.enemies[0].bossCast?.stage===2) {
            return {cast:g.enemies[0].castId,labels:f.labels,gap:g.enemies[0].bossCast.gap};
          }
        }
      },s);
      assert(result);
      assert.equal(result.gap>0,wave!==8);
      await page.keyboard.press('z');
      const after=await page.evaluate(()=>{
        const frames=[];
        for(let i=0;i<125;i++)frames.push(window.advanceGame());
        const s=game(),boss=s.enemies[0];
        return {late:frames.filter(f=>f.labels.length||f.active.length).length,active:!!boss.bossCast,
          interrupts:s.thunderInterrupts};
      });
      assert.equal(after.active,false);
      assert.equal(after.late,0);
      assert.equal(after.interrupts.length,1);
      assert.equal(after.interrupts[0].castId,result.cast);
      records.push({wave,mode:'interrupt',result,after});
    }
  }
  await writeFile(out+'/records.json',JSON.stringify({records,errors}));
  assert.deepEqual(errors,[]);
},{width:390,height:844});

