import { createGameState, stepSimulation, applyDamageToEnemy, openNpcSession, upgradeMengdaCity, deliverMengdaLetter } from '../src/engine/simulation';
import {DIFFICULTY_CONFIG, WAVES} from '../src/engine/data';
import assert from 'node:assert/strict';
const input = { up:false,down:false,left:false,right:false,mouseWorldX:1200,mouseWorldY:1100 };
let total=0;
for (const difficulty of ['casual','standard','hell'] as const)
for (const level of [1,2,3])
for (const wave of [3,6,8,11,15,18])
for (const lose of [false,true]) {
  const s=createGameState({heroId:'guanping',difficulty,seed:1});
  const run=()=>stepSimulation(s,input,1/60);
  const npc=s.npcs.find(n=>n.id==='mengda')!;
  Object.assign(s.hero,{x:npc.x,y:npc.y});
  s.gold=10000;s.wood=100;s.quests.letter='carried';
  const session=()=>openNpcSession(s,'mengda')!;
  assert(deliverMengdaLetter(s,session()).ok);
  for(let i=1;i<level;i++) assert(upgradeMengdaCity(s,session()).ok);
  assert.equal(s.gold,11500-1800*(level*(level-1)/2));
  assert.equal(s.wood,115-16*(level*(level-1)/2));
  s.wave=wave;s.waveState='spawning';s.spawnQueue=[{kind:'boss_epic',isBoss:true,delay:0}];run();
  const boss=s.enemies.find(e=>!e.isWild)!;
  boss.dropItemId=undefined;s.rngState=7;
  applyDamageToEnemy(s,boss,9999999,'pure',true);
  const gold=s.gold, wood=s.wood;
  if(lose) {
    s.kongming.hp=1;s.kongming.shield=0;
    s.projectiles.push({ id:'late',kind:'arrow',fromPlayer:false,x:1200,y:1315,vx:0,vy:370,speed:370,targetX:1200,targetY:1360,damage:100,damageType:'physical',piercesMagicImmunity:false,radius:5,aoeRadius:0,ttl:1,color:'#FFF',hitIds:[] });
  }
  for(let i=0;i<20;i++) run();
  const reward=(field:'rewardWood'|'rewardGold')=>lose?0:WAVES.slice(wave-1,Math.min(18,wave+1)).reduce((a,w)=>a+Math.round(w[field]*DIFFICULTY_CONFIG[difficulty].rewardMult),0);
  assert.deepEqual([s.gold-gold,s.wood-wood,s.wave,s.outcome],[reward('rewardGold')+(lose?0:1200*level),reward('rewardWood')+(lose?0:12*level),lose?wave:Math.min(wave+2,18),lose?'defeat':wave===18?'victory':'playing'],[difficulty,level,wave,lose].join('/'));
  total++;
}
console.log('PASS',total,'boss reward paths incl 3 levels, 3 difficulties, 6 bosses, fatal arrows and survival');
