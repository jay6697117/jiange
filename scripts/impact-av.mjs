import {chromium} from 'playwright';
import {build} from 'esbuild';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const output = process.argv[2] || '.audit/s2/audio';
const source = resolve(process.argv[3] || '.');
const rounds = Number(process.argv[4] || 30);
await mkdir(output,{recursive:true});
const bundle = await build({write:false,bundle:true,format:'iife',globalName:'api',stdin:{resolveDir:source,contents:[
  'export {createGameState,applyDamageToEnemy,stepSimulation} from "./src/engine/simulation";',
  'export {beginDamageAction,queueSound} from "./src/engine/combatFeedback";',
  'export {DioramaRenderer} from "./src/game/renderer";',
  'export {gameAudio} from "./src/game/audio";',
].join('\n')}});
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--autoplay-policy=no-user-gesture-required']});
try {
  const p=await browser.newPage({viewport:{width:640,height:496}});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.stack));
  await p.setContent('<canvas width=640 height=496></canvas>');
  await p.addScriptTag({content:bundle.outputFiles[0].text});
  await p.exposeFunction('saveChunk',async data=>writeFile(output+'/contact.webm',Buffer.from(data,'base64'),{flag:'a'}));
  await writeFile(output+'/contact.webm','');
  const {rows:result,timings} = await p.evaluate(async count=>{
    const {createGameState,applyDamageToEnemy,stepSimulation,DioramaRenderer,gameAudio,queueSound,beginDamageAction}=api;
    const canvas=document.querySelector('canvas');
    const ctx=canvas.getContext('2d');
    const renderer=new DioramaRenderer();
    const audio=new AudioContext({sampleRate:48000,latencyHint:'interactive'});
    await audio.resume();
    const dest=audio.createMediaStreamDestination();
    // Keep the recording track alive during silence between strikes.
    const clock=audio.createConstantSource();
    clock.offset.value=0;
    clock.connect(dest);
    clock.start();
    // The left channel carries the full mix. The right taps only the same contact nodes.
    const split=audio.createChannelMerger(2);
    split.connect(dest);
    let tappingContact=false;
    const original=AudioNode.prototype.connect;
    AudioNode.prototype.connect=function(node,...args){
      if(node===audio.destination){
        original.call(this,split,0,0);
        if(tappingContact)original.call(this,split,0,1);
      }
      return original.call(this,node,...args);
    };
    gameAudio.ctx=audio;
    const stream=canvas.captureStream(60);
    stream.addTrack(dest.stream.getAudioTracks()[0]);
    const recorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8,pcm',videoBitsPerSecond:1700000});
    // Do not encode blobs or transfer frames through the debug channel during playback.
    const chunks=[];
    recorder.ondataavailable=e=>chunks.push(e.data);
    const timings=[];
    const stopped=new Promise(resolve=>recorder.onstop=resolve);
    const idle={up:false,down:false,left:false,right:false,mouseWorldX:1200,mouseWorldY:1100};
    const s=createGameState({heroId:'guanping',difficulty:'standard',seed:63});
    Object.assign(s.hero,{x:1160,y:1040,attackTimer:1e5,facing:0});
    s.cameraX=1160;s.cameraY=1040;s.waveTimer=1e5;s.kongming.attackTimer=1e5;
    s.towers=[];s.banners=[];s.soundQueue=[];
    const enemies=s.enemies.slice(0,4);
    for(const [i,e] of enemies.entries())Object.assign(e,{x:1260+(i%2)*70,y:1040-96*Math.floor(i/2),hp:1e8,maxHp:1e8,stunTimer:1e5,attackTimer:1e5,isWild:false,isBoss:false});
    s.enemies=enemies;
    renderer.render(ctx,s,640,496);
    const rows=[],modes=['single','rapid','area','full'];
    const play=gameAudio.play.bind(gameAudio);
    gameAudio.play=(ev,level)=>{
      tappingContact=ev.type.startsWith('contact');
      if(tappingContact)rows.at(-1).queued.push([ev.type,ev.actionId]);
      if(rows.length)(rows.at(-1).mix??=[]).push(ev.type);
      play(ev,level);
      tappingContact=false;
    };
    const frame=()=>new Promise(requestAnimationFrame);
    let t=await frame(),next=t+420,previous=t,marker=0,second=0;
    recorder.start(900);
    while(t<next || rows.length<4*count){
      t=await frame();
      const dt=Math.min(0.05,(t-previous)/1000);previous=t;
      let struck=false;
      const mode=modes[Math.floor(rows.length/count)];
      const hit=(mode,late=false)=>{
        if(mode==='full'){
          const types=['swing','death','death','gold','swing','death','death','swing'];
          for(let i=0;i<16;i++)queueSound(s,{type:types[i%types.length],weight:1});
        }
        const action=beginDamageAction(s,'hero',s.hero,mode==='full'||mode==='area'?'heavy':'normal');
        const targets=mode==='area'?enemies:enemies.slice(0,1);
        for(const e of targets)applyDamageToEnemy(s,e,144,'physical',true,false,0,true,undefined,action);
        s.hero.attackAnim=1;
        if(!late)rows.push({mode,frame:t,action:action.id,targets:targets.length,queued:[],hitFlash:enemies[0].hitFlash});
        else rows.at(-1).secondMs=t-rows.at(-1).frame;
        struck=true;
      };
      if(second && t>=second){
        hit('rapid',true);second=0;
      }else if(t>=next && mode){
        hit(mode);
        if(mode==='rapid')second=t+25;
        next=t+420;marker=t+146;
      }
      stepSimulation(s,idle,dt);
      renderer.render(ctx,s,640,496);
      gameAudio.playQueued(s.soundQueue);
      timings.push([t,performance.now(),audio.currentTime]);
      ctx.fillStyle=t<marker?'white':'black';
      ctx.fillRect(0,0,24,24);
      if(struck)rows.at(-1).renderedAt=performance.now();
    }
    recorder.stop();
    await stopped;
    await audio.close();
    for(const chunk of chunks){
      const bytes=new Uint8Array(await chunk.arrayBuffer());
      let binary='';
      for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));
      await window.saveChunk(btoa(binary));
    }
    return {rows,timings};
  },rounds);
  await writeFile(output+'/frames.json',JSON.stringify(timings));
  await writeFile(output+'/events.json',JSON.stringify(result,null,2));
  assert.deepEqual(errors,[]);
  assert.equal(result.length,4*rounds);
  const misses=result.filter(r=>r.hitFlash<=0 || r.queued.length!==1 || r.queued[0][1]!==r.action);
  console.log('actions',result.length,'missing or duplicate',misses.length,'max rapid separation', Math.max(...result.map(r=>r.secondMs||0)));
  assert.deepEqual(misses,[]);
  for(const event of result.filter(r=>r.mode==='full')){
    assert.equal(event.mix.length,16);
    assert(event.mix.includes('swing')&&event.mix.includes('death')&&event.mix.includes('gold'));
  }
}finally{await browser.close()}
