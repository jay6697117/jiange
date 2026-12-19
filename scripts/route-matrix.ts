import { playRoute } from './routes';
import type { HeroId, DifficultyId } from '../src/engine/types';

const [start='101',end='130',heros='guanping',difficulties='standard',modes='default,thunder,old',paths='hold,push',caps='Infinity',bots]=process.argv.slice(2);
if (bots!==undefined && !['1','2','3'].includes(bots)) throw new Error('Expected 1, 2 or 3 teammates');
for(const hero of heros.split(',') as HeroId[])
for(const difficulty of difficulties.split(',') as DifficultyId[])
for(let seed=+start;seed<=+end;seed++)
for(const route of paths.split(',') as ('hold'|'push')[])
for(const mode of modes.split(',') as ('default'|'thunder'|'old')[])
for(const cap of caps.split(','))console.log(JSON.stringify(playRoute(seed,route,mode,hero,difficulty,+cap,undefined,bots?+bots as 1|2|3:undefined)));

