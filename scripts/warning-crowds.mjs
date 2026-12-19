import assert from 'node:assert/strict';
import {createGameState,callNextWaveEarly,stepSimulation,issueMoveOrder} from '../src/engine/simulation.ts';
import {sampleBoundary} from '../src/engine/telegraph.ts';
import {getCamera,project} from '../src/game/viewport.ts';
import {warningLabels} from '../src/game/warningOverlay.ts';
import {sizes} from './runtime.mjs';

const idle={up:false,down:false,left:false,right:false,mouseWorldX:1200,mouseWorldY:1100};
const offsets=[0,0,0,0,240,0,-285,270,0,0,300,180,-250,-165];
const inside=(p,r)=>p.x>=r.x&&p.x<r.x+r.width&&p.y>=r.y&&p.y<r.y+r.height;
const reports=sizes.map(([w,h])=>({w,h,frames:0,arcs:0,low:0,collisions:0,worst:1,maxActive:0}));
const seeds=Number(process.argv[2]||20);
for(const wave of [7,11,15,18]) for(let seed=1;seed<=seeds;seed++){
  const s=createGameState({heroId:'guanping',difficulty:'hell',seed});
  s.wave=wave;
  s.towers=[];
  for(const actor of [s.hero,s.kongming])Object.assign(actor,{invulnTimer:120,attackTimer:120});
  assert(callNextWaveEarly(s,wave));
  for(let n=0;n<60*65&&s.wave===wave&&s.outcome==='playing';n++){
    if(n%90===0){
      const o=offsets[(n/90)%offsets.length];
      issueMoveOrder(s,1200+o,1210+o,true);
    }
    stepSimulation(s,idle,1/60);
    s.soundQueue.length=0;
    const active=s.enemies.filter(e=>!e.dying&&e.telegraphTimer>0);
    if(active.length<2)continue;
    let boundaries;
    for(const r of reports){
      const camera=getCamera(s,r.w,r.h);
      const labels=warningLabels(s,camera);
      r.frames++;
      r.maxActive=Math.max(r.maxActive,labels.length);
      assert.equal(labels.length,active.length);
      const opaque=[...labels];
      for(const l of labels)if(l.badge)opaque.push({x:l.badge.x-11,y:l.badge.y-11,width:22,height:22});
      for(const [i,a] of labels.entries())for(const b of labels.slice(i+1)){
        if(a.x<b.x+b.width&&a.y<b.y+b.height&&b.x<a.x+a.width&&b.y<a.y+a.height)r.collisions++;
      }
      boundaries??=labels.flatMap(l=>sampleBoundary(l.zone));
      for(const loop of boundaries){
        let visible=0,lost=0;
        for(const p of loop){
          const pixel=project(camera,p.x,p.y);
          if(!inside(pixel,camera))continue;
          visible++;
          if(opaque.some(b=>inside(pixel,b)))lost++;
        }
        if(!visible)continue;
        r.arcs++;
        const ratio=1-lost/visible;
        if(ratio<r.worst){r.worst=ratio;r.example={wave,seed,n,lost,visible}}
        if(ratio<.85)r.low++;
      }
    }
  }
}
for(const r of reports)console.log(JSON.stringify(r));
for(const r of reports)assert(!r.collisions&&!r.low&&r.maxActive>=2&&r.arcs>0);

