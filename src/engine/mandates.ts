import { MANDATE_CARDS } from './data';
import { dist, HAZARD_TICK_SECONDS, hazardTickDamage } from './math';
import type { EnemyEntity, GameState, MandateCardId } from './types';

export const MANDATE_DECK = Object.keys(MANDATE_CARDS) as readonly MandateCardId[];
export const MAX_MANDATE_LEVEL = 5;

export function mandateReserve(
  hand: readonly MandateCardId[],
  deck: readonly MandateCardId[] = MANDATE_DECK,
): [MandateCardId, MandateCardId] {
  const [first, second] = deck.filter(id => !hand.includes(id));
  return [first, second];
}

export function normalizeElixir(value: number): number {
  const nearest = Math.round(value);
  return value >= nearest - 1e-9 && value <= nearest + 1e-9 ? nearest : value;
}

export function mandateValues(level: number, wave: number, heroAtk: number) {
  const multiplier = 1 + (level - 1) * 0.35;
  const thunderBase = 950 + wave * 320;
  return {
    xuanwuHp: Math.round(4500 * multiplier + wave * 550),
    xuanwuAtk: Math.round(140 * multiplier + wave * 24),
    xuanwuSeconds: 11,
    fireDps: Math.round((260 + wave * 85) * multiplier),
    fireSeconds: 5.5,
    oxGold: Math.round(450 * multiplier),
    healRate: 0.25,
    repairRate: 0.35,
    hasteSeconds: 6.5,
    thunderDamage: Math.round((thunderBase + heroAtk * 3.2) * multiplier),
    thunderStun: 1.8,
    thunderBase,
    multiplier,
  };
}

export function mandatePreview(id: MandateCardId, level: number, wave: number, heroAtk?: number): string {
  const current = mandateValues(level, wave, heroAtk ?? 0);
  const next = mandateValues(Math.min(MAX_MANDATE_LEVEL, level + 1), wave, heroAtk ?? 0);
  const change = (a: number, b: number) => level < MAX_MANDATE_LEVEL ? `${a}→${b}` : String(a);
  switch (id) {
    case 'xuanwu_taunt':
      return `生命${change(current.xuanwuHp, next.xuanwuHp)} · 攻击${change(current.xuanwuAtk, next.xuanwuAtk)} · 持续${current.xuanwuSeconds}秒不变`;
    case 'fire_barrels':
      return `每${HAZARD_TICK_SECONDS}秒纯伤${change(hazardTickDamage(current.fireDps), hazardTickDamage(next.fireDps))} · 持续${current.fireSeconds}秒不变`;
    case 'wooden_ox':
      return `赏金${change(current.oxGold, next.oxGold)}金 · 孔明回${current.healRate * 100}%、塔修${current.repairRate * 100}%不变`;
    case 'swift_march':
      return `攻速与移速提升${current.hasteSeconds}秒 · 升阶不变`;
    case 'sky_thunder': {
      const damage = heroAtk === undefined
        ? `(${current.thunderBase}+攻击×3.2)×${change(Math.round(current.multiplier * 100), Math.round(next.multiplier * 100))}%`
        : change(current.thunderDamage, next.thunderDamage);
      return `一击纯伤${damage} · 打断并眩晕${current.thunderStun}秒不变`;
    }
  }
}

export function thunderTarget({ enemies, kongming, hero }: GameState): EnemyEntity | undefined {
  let best: EnemyEntity | undefined;
  let bestDistance = Infinity;
  let bestIsCastingBoss = false;
  for (const enemy of enemies) {
    if (enemy.isWild || enemy.dying || enemy.hp <= 0) continue;
    const distance = dist(kongming.x, kongming.y, enemy.x, enemy.y);
    if (distance > 900 && (hero.dead || hero.hp <= 0 || dist(hero.x, hero.y, enemy.x, enemy.y) > 650)) continue;
    const castingBoss = enemy.isBoss && (enemy.telegraphTimer > 0 || !!enemy.bossCast);
    if (castingBoss !== bestIsCastingBoss) {
      if (!castingBoss) continue;
    } else if (distance > bestDistance || (distance === bestDistance && best && enemy.id >= best.id)) {
      continue;
    }
    best = enemy;
    bestDistance = distance;
    bestIsCastingBoss = castingBoss;
  }
  return best;
}
