import { playRoute } from './routes';
import { protectionRules } from '../src/engine/protection';
import { createGameState } from '../src/engine/simulation';
import type { HeroId, DifficultyId } from '../src/engine/types';

const heroes = ['guanping','zhaotong','fazheng','zhaoyun','jiangwei'] as const;
const [first = '101', last = '130', group = heroes.join(','), levels = 'hell,standard,casual'] = process.argv.slice(2);
for(const hero of group.split(',') as HeroId[]) for(const tier of levels.split(',') as DifficultyId[]){
  const settings = { heroId: hero, difficulty: tier, seed: 101, bonusGift: false };
  if (createGameState(settings).hero.id!==hero) throw new Error('Invalid hero');
  for(let seed=+first;seed<=+last;seed++) for(const route of ['hold','push'] as const){
    // All, none and the release rule are identical outside hell. In hell, the shipped
    // behavior uses the capped arm for Jiang Wei and the uncapped arm for everyone else.
    for(const scope of (tier==='hell'?['none','all'] as const:['jiangwei'] as const)){
      protectionRules.hellFortify=scope;
      console.log(JSON.stringify({...playRoute(seed,route,'default',hero,tier,Infinity,undefined,undefined,false),scope}));
    }
  }
}

