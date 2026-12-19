import { HERO_DEFINITIONS } from '../engine/data';
import { qilinLimited } from '../engine/protection';
import type { HeroId, DifficultyId } from '../engine/types';

export function skillDescription(hero: HeroId, difficulty: DifficultyId, idx: number): string {
  const skill = HERO_DEFINITIONS[hero].skills[idx];
  if (hero !== 'jiangwei' || idx !== 1) return skill.description;
  if (!qilinLimited(difficulty)) return '回复自身与孔明生命，为孔明叠加护盾。';
  return '回复自身生命。孔明回血至多为生命上限的12%，临时盾至多20%，持续6秒，优先消耗，重放替换余盾。此技能冷却至少8秒。';
}
