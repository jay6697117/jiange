import type { DifficultyId, HeroId, KongmingEntity } from './types';

export const protectionRules = {
  standardQilin: true,
  hellQilin: true,
  hellFortify: 'jiangwei' as 'all' | 'jiangwei' | 'none',
};

export function qilinLimited(difficulty: DifficultyId): boolean {
  if (difficulty === 'standard') return protectionRules.standardQilin;
  return difficulty === 'hell' && protectionRules.hellQilin;
}

export function fortifyLimit(difficulty: DifficultyId, heroId: HeroId): number {
  if (difficulty !== 'hell') return Infinity;
  const scope = protectionRules.hellFortify;
  return scope === 'all' || (scope === 'jiangwei' && heroId === 'jiangwei') ? 3 : Infinity;
}

export function clearQilinGuard(k: KongmingEntity): void {
  if (!k.qilinGuard) return;
  k.shield -= k.qilinGuard.remaining;
  k.qilinGuard = null;
}

export function protectKongming(k: KongmingEntity, heal: number, elapsed: number, difficulty: DifficultyId): void {
  let recovery = Math.round(heal * 1.3);
  let shield = Math.round(heal * 0.8);
  if (qilinLimited(difficulty)) {
    recovery = Math.min(recovery, Math.floor(k.maxHp * 12 / 100));
    shield = Math.min(shield, Math.floor(k.maxHp / 5));
    clearQilinGuard(k);
    k.qilinGuard = { remaining: shield, expiresAt: elapsed + 6 };
  }
  k.hp = Math.min(k.maxHp, k.hp + recovery);
  k.shield += shield;
}
