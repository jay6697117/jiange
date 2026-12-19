import {mkdir, readFile, writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {gameBrowser, sizes, readControls} from './runtime.mjs';

const [output='.audit/s2/after',dist='dist',fixture='.audit/s2/warn18.json']=process.argv.slice(2);
await mkdir(output,{recursive:true});
const shotState=JSON.parse(await readFile(fixture,'utf8'));
const log=[];
await gameBrowser(async({page,url,errors})=>{
  await page.goto(url+'?autostart=1',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.game()?.elapsed>0);
  await page.evaluate(async()=>await document.fonts.ready);
  for(const [width,height] of sizes){
    await page.setViewportSize({width,height});
    await page.evaluate(base=>{
      const s=window.game();
      Object.assign(s, base, {hero:{...s.hero,...base.hero},kongming:{...s.kongming,...base.kongming},quests:{...s.quests,...base.quests},hitstop:3600});
      for(const e of s.enemies)if(e.telegraphTimer>0)e.telegraphReaction=0;
    },shotState);
    await page.waitForTimeout(380);
    const controls=await page.evaluate(readControls);
    const metadata=await page.evaluate(()=>{
      const s=window.game();
      return {elapsed:s.elapsed,wave:s.wave,hero:s.hero.id,position:[s.hero.x,s.hero.y],camera:[s.cameraX,s.cameraY],hp:s.hero.hp,enemyCount:s.enemies.length};
    });
    assert.equal(metadata.elapsed,shotState.elapsed);
    const failures=controls.filter(b=>b.clipped||!b.hit||b.w<43.99||b.h<43.99);
    const filename=width+'x'+height;
    const hudRects=await page.evaluate(()=>[...document.querySelectorAll('.command-bar,.flank-left,.flank-right')].map(el=>
      el.getBoundingClientRect().toJSON()).filter(r=>r.width>0&&r.height>0));
    log.push({filename,metadata,controls,hudRects,failures});
    console.log(filename,'controls',controls.length,'small, clipped or obscured',failures.length,failures.map(b=>b.name.slice(0,12)).join(' '));
    await page.screenshot({path:output+'/'+filename+'.png',timeout:45000});
  }
  await writeFile(output+'/results.json',JSON.stringify({errors,log},null,2));
  if(dist==='dist'){
    assert.deepEqual(errors,[]);
    for(const snapshot of log){
      assert(snapshot.controls.length >= 16);
      assert.deepEqual(snapshot.failures,[]);
    }
  }
},{dist});
