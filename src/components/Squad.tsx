import { Users } from 'lucide-react';
import type { AllySummon } from '../engine/types';

export type BotCount = 1 | 2 | 3;
export const DEFAULT_BOT_COUNT: BotCount = 2;
export interface SquadChoice {
  botCount: BotCount;
  onBotCount: (count: BotCount) => void;
}

export function SquadPicker({ botCount, onBotCount }: SquadChoice) {
  return (
    <div className="squad-picker" role="group" aria-label="人机队友人数">
      <div>
        <strong><Users size={16} aria-hidden />人机队友</strong>
        <span>每局随机选将</span>
      </div>
      {([1, 2, 3] as const).map(count => (
        <button type="button" key={count} aria-label={`${count} 名人机队友`}
          data-bots={count} aria-pressed={count === botCount} onClick={() => onBotCount(count)}>
          <b className="font-cartoon-num">{count}</b> 位
        </button>
      ))}
    </div>
  );
}

const roles = { guard: '守城', vanguard: '先锋', support: '支援' };

export function SquadReport({ allies, final = false }: { allies: AllySummon[]; final?: boolean }) {
  const bots = allies.filter(a => a.teammate);
  if (!bots.length) return null;
  return (
    <section aria-label="队友战报" className="squad-report">
      <h3>人机队友 · {bots.length} 位<span>击杀计入全队</span></h3>
      {bots.map(({id, name, hp, maxHp, teammate}) => {
        const { role, respawnTimer, status, kills, damage } = teammate!;
        return (
          <div key={id}>
            <strong><small>{roles[role]}</small>{name}</strong>
            <span>{kills} 击杀 · {Math.round(damage).toLocaleString('zh-CN')} 伤害</span>
            {!final && <p>{hp > 0 ? `${status} · 生命 ${Math.ceil(hp)}/${maxHp}` :
              `${Math.ceil(respawnTimer)} 秒后复活`}</p>}
          </div>
        );
      })}
    </section>
  );
}
