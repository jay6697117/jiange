// Repeatable full-run strategies, sampled every 18 input ticks at 60 Hz.
import assert from 'node:assert/strict';
import { MANDATE_SLOT_LOCK_MS } from '../src/game/keys';
import * as g from '../src/engine/simulation';
import { MANDATE_CARDS } from '../src/engine/data';
import { mandateReserve, normalizeElixir } from '../src/engine/mandates';
import type { GameState, EnemyEntity, HeroId, DifficultyId, MandateCardId } from '../src/engine/types';

type Route = 'hold' | 'push';
type Mode = 'old' | 'default' | 'thunder';
type Point = {x:number;y:number};
type Threat = {blockedSteps?:number[];id:number;wave:number;start:number;eligible?:number;interrupted?:number;killed?:boolean;actionId?:number;canceled?:boolean};
const dist=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
const idle={up:false,down:false,left:false,right:false,mouseWorldX:1200,mouseWorldY:700};
const thunder='sky_thunder';
// A boss remains interruptible between stages, even when no zone is displayed.
const interruptible = (e: EnemyEntity) => e.telegraphTimer > 0 || !!('bossCast' in e && e.bossCast);
const bossWaves=new Set([3,6,8,11,15,18]);
const nearest=(hero:Point,list:EnemyEntity[])=>list.reduce<EnemyEntity|undefined>((best,e)=>
  !best||dist(hero,e)<dist(hero,best)?e:best,undefined);

export function playRoute(seed:number,route:Route,mode:Mode,heroId:HeroId='guanping',
  difficulty:DifficultyId='standard',maxFort=Infinity,observe?:(s:GameState,step:number,stage:'before'|'after')=>void,botCount?:1|2|3,spendSurplus=true) {
  const s=g.createGameState({heroId,difficulty,seed,bonusGift:false,botCount});
  const h=s.hero,k=s.kongming;
  const attacking=route==='push';
  const calls=new Map<number,Threat>();
  let clock=0,previous='',lastOrder=-10,delivered=false,deliverStep=0;
  let investedWave=0;
  let deaths=0,waiting=0,oxGold=0,repairs=0,restores=0,heals=0,plays=0;
  const towers=s.towers.map(t=>({id:t.id,events:0,down:0}));
  const deck=s.mandateDeck.slice();
  const lastHand=s.mandateHand.slice();
  const used=new Set<number>();
  const trace:number[]=[];
  const slotReady=[0,0,0];
  const waveEnds:number[]=[];
  function card(id:MandateCardId){
    const slot=s.mandateHand.indexOf(id);
    if(slot<0||clock<slotReady[slot]||s.mandateCds[id]>0||normalizeElixir(s.elixir)<MANDATE_CARDS[id].cost)return false;
    if(mode==='thunder'&&id!==thunder){
      // Do not spend the repair budget on a secondary card while waiting to revive a tower, unless forced to defend in melee.
      if(id!=='wooden_ox'&&s.mandateHand.includes('wooden_ox')&&s.mandateCds.wooden_ox<=2&&
        s.towers.some(t=>t.hp<=0)&&!s.enemies.some(e=>!e.dying&&!e.isWild&&dist(e,h)<195)&&s.elixir-MANDATE_CARDS[id].cost<4)return false;
      const hasBolt=s.mandateHand.includes(thunder);
      const plan=bossWaves.has(s.wave)&&(s.waveState==='countdown'||s.enemies.some(e=>e.isBoss&&!e.isWild&&e.hp>0)||s.spawnQueue.length>0);
      if(plan&&hasBolt&&s.mandateCds[thunder]<5&&s.enemies.some(e=>e.isBoss&&!e.isWild&&e.hp>0)&&
        id!=='wooden_ox'&&s.elixir-MANDATE_CARDS[id].cost<6)return false;
      const next=plan&&!hasBolt?thunder:!s.mandateHand.includes('wooden_ox')?'wooden_ox':
        !s.mandateHand.includes('fire_barrels')?'fire_barrels':null;
      if(next){
        const pick=mandateReserve(s.mandateHand).indexOf(next) as 0|1;
        if(s.mandateChoice!==pick)assert(g.selectMandateReserve(s,pick,s.mandateVersion));
      }
    }
    const gold=s.gold,hp=k.hp;
    const before=id==='wooden_ox'?s.towers.map(t=>t.hp):[];
    const missing=deck.find(c=>!lastHand.includes(c))!;
    if(!g.castMandateCard(s,slot as 0|1|2,s.mandateVersion).ok)return false;
    if(mode!=='thunder'){
      lastHand[slot]=missing;
      assert.deepEqual(s.mandateHand,lastHand);
    }
    if(mode==='old')s.mandateHand[slot]=missing;
    plays++;
    slotReady[slot]=clock+Math.ceil(60*MANDATE_SLOT_LOCK_MS/1000);
    trace.push(clock,deck.indexOf(id),slot);
    if(id==='wooden_ox'){
      oxGold+=s.gold-gold;
      heals+=k.hp-hp;
      s.towers.forEach((t,i)=>{
        repairs+=t.hp-before[i];
        if(before[i]===0&&t.hp>0)restores++;
      });
    }
    return true;
  }
  function manage(){
    const enemies=s.enemies.filter(e=>!e.isWild&&!e.dying&&e.hp>0);
    const boss=enemies.find(e=>e.isBoss);
    if(s.wave===1){
      if(clock===120)assert(g.issueOpeningOrder(s,attacking?'hero':'tower',1).ok);
      return;
    }
    const preparing=s.waveState==='countdown';
    const plan=mode==='thunder'&&bossWaves.has(s.wave);
    if(plan&&!s.mandateHand.includes(thunder)){
      const choice=mandateReserve(s.mandateHand).indexOf(thunder) as 0|1;
      if(s.mandateChoice!==choice)assert(g.selectMandateReserve(s,choice,s.mandateVersion));
      // If the reserve would otherwise be blocked by two situational cards,
      // use haste while still in preparation to have the interrupt ready when enemies arrive.
      if(preparing&&!s.mandateHand.includes('wooden_ox')&&s.elixir>=9)card('swift_march');
    }
    if(mode==='thunder'&&boss&&interruptible(boss)&&s.mandateHand.includes(thunder)&&
      s.mandateCds[thunder]<=0&&normalizeElixir(s.elixir)>=6&&
      (dist(k,boss)<=900||(!h.dead&&dist(h,boss)<=650))){
      const id=boss.castId!;
      const row=calls.get(id)!;
      assert(row&&!row.eligible);
      // Report physical input contention separately. Never credit a suppressed press.
      if (clock < slotReady[s.mandateHand.indexOf(thunder)]) {
        (row.blockedSteps ??= []).push(clock);
        return;
      }
      row.eligible=clock;
      assert(card(thunder));
      const mark=s.thunderInterrupts.at(-1)!;
      assert(mark.castId===id&&!used.has(mark.actionId)&&mark.enemyId===boss.id);
      assert(boss.dying||boss.hp<=0||!interruptible(boss));
      row.interrupted=clock; row.killed=mark.killed; row.actionId=mark.actionId;
      row.canceled=!interruptible(boss)||boss.hp<=0||!!boss.dying; used.add(mark.actionId);
    }
    // Outside a boss encounter, use a banked strike for emergencies instead of clogging the hand.
    if(mode==='thunder'&&!plan&&!h.dead&&h.hp<h.derived.maxHp*.75&&enemies.some(e=>dist(e,h)<210))card(thunder);
    const atKeep=enemies.filter(e=>dist(e,k)<390).length;
    const atHero=enemies.filter(e=>dist(e,h)<195).length;
    const hurt=s.towers.some(t=>t.hp<t.maxHp*.75);
    if(s.elixir>=8.5||hurt||k.hp<k.maxHp*.78)card('wooden_ox');
    if(atKeep>=3||(boss&&dist(boss,k)<400))card('xuanwu_taunt');
    if(enemies.some(e=>dist(e,k)<700)&&(enemies.length>=2||boss)&&
      (atKeep>=2||s.elixir>=7||(boss&&dist(boss,k)<500)))card('fire_barrels');
    if(atHero>=2&&(s.elixir>=8||boss))card('swift_march');
    if(mode==='thunder'&&!s.mandateHand.includes('wooden_ox')&&(s.elixir>=9||hurt)){
      if(!s.mandateHand.includes('fire_barrels')&&!card('swift_march')&&enemies.length)card('xuanwu_taunt');
    }
    if(k.shield<550&&(atKeep>=2||k.hp<k.maxHp*.8)&&!(h.consumableCds.kongming_aegis>0))g.useConsumableItem(s,'kongming_aegis');
    if(!h.dead&&(h.hp<h.derived.maxHp*.53||h.mp<h.derived.maxMp*.35)&&!(h.consumableCds.hp_elixir>0))g.useConsumableItem(s,'hp_elixir');
    if(preparing){
      if(attacking&&s.wave>=9&&!delivered&&s.quests.letter==='carried'){
        const npc=s.npcs.find(entry=>entry.id==='mengda')!;
        if(!deliverStep){if(g.warpToZone(s,'newcity'))deliverStep=1;}
        else if(dist(h,npc)<135){
          const session=g.openNpcSession(s,npc.id);
          if(session!==null)delivered=g.deliverMengdaLetter(s,session).ok;
          g.closeNpcSession(s);
        }else if(h.targetX===null)g.issueMoveOrder(s,npc.x,npc.y,true);
        return;
      }
      if(delivered&&deliverStep===1){if(g.warpToZone(s,'jiange'))deliverStep=2;return;}
      if(k.fortifyLevel<maxFort&&(k.hp<k.maxHp*.7||(s.wave>=8&&k.fortifyLevel<3)))g.fortifyKongming(s);
      const tower=s.towers.slice().sort((a,b)=>a.level-b.level||Number(a.kind==='arrow')-Number(b.kind==='arrow')).find(t=>t.level<5);
      if(attacking){
        if(!h.bags[0].includes('chain_mail'))g.buyShopItem(s,'chain_mail');
        if(h.bags[0].filter(id=>id==='armor_piercer').length<3&&h.bags[0].includes(null))g.buyShopItem(s,'armor_piercer');
        if(s.wave>=4&&!h.bags[0].includes('vamp_mask')&&h.bags[0].includes(null))g.buyShopItem(s,'vamp_mask');
      }
      if(tower)g.upgradeTower(s,tower.id);
      if(s.wave>=6&&s.mandateLevel<5)g.upgradeMandateLevel(s);
      if(s.wave>=8&&!tower){
        if(attacking&&s.gold>=1800)g.buyAttributeTome(s,'str');
        if(s.wave>=10&&k.fortifyLevel<maxFort)g.fortifyKongming(s);
        // After all four towers are fully upgraded, spend a small part of surplus gold on defense.
        if(!attacking&&spendSurplus&&investedWave!==s.wave&&s.gold>=10000){
          assert(g.buyAttributeTome(s,'str',5,'defense-'+s.wave).ok);
          investedWave=s.wave;
        }
      }
      if(attacking&&s.waveTimer>8&&s.waveTimer<=10.5)g.callNextWaveEarly(s,s.wave);
    }
    if(!attacking||h.dead||(s.wave>=9&&s.quests.letter==='carried'))return;
    const danger=enemies.find(e=>e.telegraphTimer>0&&Math.hypot(h.x-e.telegraphX,h.y-e.telegraphY)<e.telegraphRadius+22);
    if(danger&&h.hp<h.derived.maxHp*.8){
      const angle=Math.atan2(h.y-danger.telegraphY,h.x-danger.telegraphX);
      g.issueMoveOrder(s,danger.telegraphX+Math.cos(angle)*(danger.telegraphRadius+75),
        danger.telegraphY+Math.sin(angle)*(danger.telegraphRadius+75),true);
      return;
    }
    const raiders=enemies.filter(e=>e.policy==='stealth_assassin'&&e.y>960);
    const shooters=enemies.filter(e=>(e.policy==='mystic_support'||e.policy==='ranged_kiter')&&dist(h,e)<510);
    const target=nearest(h,raiders.length?raiders:shooters.length?shooters:enemies);
    if(target&&(target.id!==previous||s.elapsed-lastOrder>2)){
      g.issueMoveOrder(s,target.x,target.y);
      previous=target.id;lastOrder=s.elapsed;
    }
    if(!target&&preparing&&dist(h,k)>350&&h.targetX===null)g.issueMoveOrder(s,1200,1210,true);
    if(target){
      const d=dist(h,target),theta=h.facing-Math.atan2(target.y-h.y,target.x-h.x);
      if(d<225&&Math.abs(Math.atan2(Math.sin(theta),Math.cos(theta)))<1.1&&h.skillCooldowns[0]===0)g.castHeroSkill(s,0);
      if(d<290&&(target.isBoss||atHero>=2)&&h.skillCooldowns[1]===0)g.castHeroSkill(s,1);
      if(d<165&&(target.isBoss||atHero>=3)&&h.skillCooldowns[3]===0)g.castHeroSkill(s,3);
    }
  }
  const live=s.towers.map(t=>t.hp>0);
  let waveStart=0;
  let timeout=false;
  for(;s.outcome==='playing'&&clock<60*2100;clock++){
    const wave=s.wave;
    if(clock%18===0||clock===120)manage();
    const time=s.elapsed,wasDead=h.dead;
    for(let i=0;i<live.length;i++)live[i]=s.towers[i].hp>0;
    observe?.(s,clock,'before');
    g.stepSimulation(s,idle,1/60);
    observe?.(s,clock,'after');
    s.soundQueue.length=0;
    if(wasDead)waiting+=s.elapsed-time;
    if(!wasDead&&h.dead)deaths++;
    for(let i=0;i<live.length;i++){
      if(live[i]&&s.towers[i].hp<=0)towers[i].events++;
      if(!live[i])towers[i].down+=s.elapsed-time;
    }
    for(const e of s.enemies){
      if(!e.isWild&&e.isBoss&&interruptible(e)&&e.castId&&!calls.has(e.castId)){
        calls.set(e.castId,{id:e.castId,wave,start:clock});
      }
    }
    if(s.wave!==wave||s.outcome!=='playing'){
      waveEnds[wave]=clock;
      waveStart=clock;
    }
    if(clock-waveStart>60*240){timeout=true;break;}
  }
  assert.equal(s.thunderInterrupts?.length??0,used.size);
  return {seed,route,mode,heroId,difficulty,maxFort,botCount,fort:k.fortifyLevel,wave:s.wave,clock,timeout,waveEnds,
    outcome:s.outcome,elapsed:s.elapsed,rng:s.rngState,plays,trace,oxGold,repairs,restores,heals,
    towers,deaths,waiting,delivered,casts:[...calls.values()]};
}

