// Captures loss events without changing a combat decision or reading a net HP delta.
import assert from 'node:assert/strict';
import { createGameState } from '../src/engine/simulation';
import type { GameState, KongmingDamageEvent } from '../src/engine/types';
import { playRoute } from './routes';

type Wave = {
  wave: number; start: number; elapsed: number; frames: number; towers: number;
  peak: number; damage: number; keep: number; shield: number; lost: number;
  threats: number; seen: boolean;
};
function observeLoss(s: GameState, loss: (damage: number, down: boolean, event?: KongmingDamageEvent) => void) {
  for (const t of s.towers) {
    let hp = t.hp;
    // Towers have no expiring shields. Melee and projectile impacts both clamp HP to zero.
    Object.defineProperty(t, 'hp', {
      configurable: true, enumerable: true, get: () => hp,
      set(value: number) {
        if (value < hp) loss(hp - value, value === 0);
        hp = value;
      },
    });
  }
  const history = s.kongmingDamageHistory;
  Object.defineProperty(history, 'push', {
    configurable: true, enumerable: false,
    value(...events: KongmingDamageEvent[]) {
      for (const event of events) loss(event.hpDamage + event.shieldDamage, false, event);
      return Array.prototype.push.apply(history, events);
    },
  });
}
function meter() {
  const hits: [number,number][] = [];
  let total = 0;
  return (now: number, loss: number) => {
    while (hits.length && hits[0][0] <= now - 5 + 1e-8) total -= hits.shift()![1];
    hits.push([now, loss]);
    total += loss;
    return total;
  };
}
function sample(seed:number, mode:'default'|'thunder', bots?:1|2|3) {
  const rows: Wave[] = [], skipped: number[] = [];
  let now: Wave, measure = meter();
  function observe(s: GameState, step:number, stage:'before'|'after') {
    if (stage === 'before') {
      if (step === 0) observeLoss(s, (damage, down, event) => {
        now.damage += damage;
        now.peak = Math.max(now.peak, measure(s.elapsed, damage));
        if (event) {
          now.keep += event.hpDamage;
          now.shield += event.shieldDamage;
        } else now.towers += damage;
        if (down) now.lost++;
      });
      if (now?.wave !== s.wave) {
        measure = meter();
        now = {wave:s.wave,start:s.elapsed,elapsed:0,frames:0,towers:0,peak:0,damage:0,keep:0,
          shield:0,lost:0,threats:0,seen:false};
        rows.push(now);
      }
    } else {
      now.frames++;
      now.seen ||= s.waveState === 'spawning' || s.waveState === 'fighting';
      now.elapsed = s.elapsed - now.start;
      if (s.wave > now.wave + 1) skipped.push(now.wave + 1);
    }
  }
  const run = playRoute(seed,'hold',mode,'guanping','standard',Infinity,observe,bots);
  for (const row of rows) {
    row.threats = run.casts.filter(c => c.wave === row.wave).length;
    assert.equal(row.damage,row.keep + row.shield + row.towers);
  }
  assert.equal(rows.reduce((a,b)=>a+b.lost,0),run.towers.reduce((a,b)=>a+b.events,0));
  return {...run,rows,skipped};
}
const check = createGameState({heroId:'guanping', difficulty:'standard', seed:1, bonusGift:false});
let lost = 0;
observeLoss(check, n=>lost+=n);
check.towers[0].hp -= 100;
check.towers[0].hp += 80;
check.kongming.shield = 500;
check.kongming.shield = 0;
assert.equal(lost,100);
const windowSum = meter();
assert.deepEqual([windowSum(0,100),windowSum(4.9999,50),windowSum(5,1)],[100,150,51]);
const [low='851',high='930',policy='default,thunder',count='2'] = process.argv.slice(2);
assert(['0','1','2','3'].includes(count));
for (let seed=Number(low);seed<=Number(high);seed++) for(const mode of policy.split(',')) {
  assert(mode==='default'||mode==='thunder');
  console.log(JSON.stringify(sample(seed,mode,+count ? +count as 1|2|3 : undefined)));
}
