import React, { useState } from 'react';
import { Check, KeyRound, Lock, Shield, Sparkles, Swords, X } from 'lucide-react';
import { DIFFICULTY_CONFIG, HERO_DEFINITIONS } from '../engine/data';
import { DifficultyId, HeroId, PersistentCodex } from '../engine/types';

interface HeroSelectModalProps {
  selectedHero: HeroId;
  difficulty: DifficultyId;
  codex: PersistentCodex;
  bonusGiftActive: boolean;
  onSelectHero: (id: HeroId) => void;
  onSelectDifficulty: (d: DifficultyId) => void;
  onUnlockHero: (id: HeroId) => void;
  onActivateBonusGift: () => void;
  onConfirmStart: () => void;
  onClose: () => void;
}

const DISPLAY_HEROES: HeroId[] = ['guanping', 'zhaotong', 'jiangwei', 'fazheng'];

export const HeroSelectModal: React.FC<HeroSelectModalProps> = ({
  selectedHero,
  difficulty,
  codex,
  bonusGiftActive,
  onSelectHero,
  onSelectDifficulty,
  onUnlockHero,
  onActivateBonusGift,
  onConfirmStart,
  onClose,
}) => {
  const [cipher, setCipher] = useState('');
  const [cipherMsg, setCipherMsg] = useState<string | null>(null);

  const zhaoyunUnlocked = codex.unlockedHeroes.includes('zhaoyun');
  const activeHeroDef = HERO_DEFINITIONS[selectedHero];

  const handleApplyCipher = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = cipher.trim().toLowerCase();
    if (!cleaned) return;

    if (cleaned === '长坂英雄尚在' || cleaned === '-z' || cleaned === 'zhaoyun') {
      onUnlockHero('zhaoyun');
      onSelectHero('zhaoyun');
      setCipherMsg('密令生效！常山赵子龙七进七出觉醒登场！');
      setCipher('');
    } else if (cleaned === 'fazheng' || cleaned === 'lby' || cleaned === '法正') {
      onUnlockHero('fazheng');
      onSelectHero('fazheng');
      setCipherMsg('密令生效！隐藏奇谋法王【法正】已解锁出战！');
      setCipher('');
    } else if (cleaned === 'beidiwang' || cleaned === 'bdw' || cleaned === '横扫八荒') {
      onActivateBonusGift();
      setCipherMsg('密令生效！开局获赐【北地王军饷】+1000 金 +10 木！');
      setCipher('');
    } else {
      setCipherMsg('未识别的虎符密令（可尝试：长坂英雄尚在 / fazheng / beidiwang）');
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4">
      <div className="wood-panel rounded-2xl w-full max-w-5xl max-h-[92vh] overflow-y-auto p-5 sm:p-6">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#8B6232]/60">
          <div>
            <h2 className="font-display text-3xl text-[#FFD452] text-stroke-sm">
              点将台 · 武将与虎符密令
            </h2>
            <p className="text-xs text-[#DFC8A2] mt-0.5">
              选择蜀汉名将与难度，或输入经典《横扫八荒》虎符密令唤醒隐藏英雄
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭点将台"
            className="w-10 h-10 rounded-xl bg-[#2A170E] border-2 border-[#8B6232] flex items-center justify-center text-[#F8EED8] hover:border-[#F5B027] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 4 Clash-Style Hero Portrait Cards (+ Zhao Yun awakened option if unlocked) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 mt-4">
          {DISPLAY_HEROES.map((id) => {
            const def = HERO_DEFINITIONS[id];
            const isUnlocked = codex.unlockedHeroes.includes(id);
            const isSelected = selectedHero === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  if (isUnlocked) onSelectHero(id);
                  else setCipherMsg(`输入密令 fazheng 或通关一次即可解锁【${def.name}】`);
                }}
                className={`group relative rounded-xl overflow-hidden border-3 text-left transition-transform cursor-pointer ${
                  isSelected
                    ? 'border-[#FFD452] scale-[1.02] shadow-[0_0_0_2px_#4A2408,0_10px_24px_rgba(245,176,39,0.35)]'
                    : 'border-[#6E4925] hover:border-[#C89B54]'
                }`}
              >
                <div className="relative aspect-[3/4] w-full bg-[#2B1910]">
                  <img
                    src={def.portraitAsset}
                    alt={`${def.name} 卡通英雄卡立绘`}
                    referrerPolicy="no-referrer"
                    className={`w-full h-full object-cover ${!isUnlocked ? 'grayscale brightness-50' : ''}`}
                  />
                  {/* Scrim for guaranteed 4.5:1 text contrast */}
                  <div
                    className="absolute inset-0"
                    style={{
                      background:
                        'linear-gradient(180deg, rgba(20,10,5,0.12) 0%, rgba(20,10,5,0.18) 48%, rgba(22,12,6,0.94) 100%)',
                    }}
                  />
                  {!isUnlocked && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-[#FFD452]">
                      <Lock className="w-8 h-8" />
                      <span className="text-xs font-bold px-2 text-center">
                        密令 fazheng 解锁
                      </span>
                    </div>
                  )}
                  {isSelected && (
                    <div className="absolute top-2.5 right-2.5 w-7 h-7 rounded-full bg-[#22C55E] border-2 border-[#093D25] flex items-center justify-center text-white">
                      <Check className="w-4 h-4 stroke-[3]" />
                    </div>
                  )}
                  <div className="absolute bottom-0 inset-x-0 p-3">
                    <div className="flex items-baseline justify-between gap-1">
                      <span className="font-display text-2xl text-[#FFF3D6] text-stroke-sm">
                        {def.name}
                      </span>
                      <span className="text-xs font-bold text-[#FFD452]">{def.title}</span>
                    </div>
                    <p className="text-[11px] text-[#E6D5B8] mt-0.5 line-clamp-1">{def.role}</p>
                    <div className="flex items-center gap-2 mt-1.5 text-[11px] font-bold text-[#D9C5A3] tabular-nums">
                      <span>力 {def.baseStr}</span>
                      <span>·</span>
                      <span>敏 {def.baseAgi}</span>
                      <span>·</span>
                      <span>智 {def.baseInt}</span>
                    </div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Awakened Zhao Yun Banner if unlocked */}
        {zhaoyunUnlocked && (
          <div className="mt-3 flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-[#0F2C44] border-2 border-[#38BDF8]">
            <div className="flex items-center gap-2.5">
              <Sparkles className="w-5 h-5 text-[#38BDF8] shrink-0" />
              <div>
                <p className="text-sm font-black text-[#E0F2FE]">
                  隐藏觉醒形态 · 常山赵子龙（七进七出无敌斩 + 龙魂灭世）
                </p>
                <p className="text-xs text-[#93C5FD]">
                  已通过「长坂英雄尚在」虎符唤醒，可直接选择出战！
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onSelectHero('zhaoyun')}
              className={`px-4 py-1.5 rounded-lg text-xs font-black cursor-pointer whitespace-nowrap shrink-0 ${
                selectedHero === 'zhaoyun'
                  ? 'bg-[#38BDF8] text-[#082F49]'
                  : 'bg-[#1E40AF] text-white hover:bg-[#2563EB]'
              }`}
            >
              {selectedHero === 'zhaoyun' ? '已选定赵子龙' : '切换赵子龙'}
            </button>
          </div>
        )}

        {/* Selected Hero Skill Preview + Difficulty + Secret Cipher */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 mt-4">
          {/* Skill Breakdown */}
          <div className="lg:col-span-7 bg-[#2A180F] border border-[#7E572C] rounded-xl p-3.5">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-black text-[#FFD452]">
                {activeHeroDef.name} · 技能一览
              </span>
              <span className="text-xs text-[#D8C19C]">
                主属性：{activeHeroDef.primaryAttr === 'str' ? '力量' : activeHeroDef.primaryAttr === 'agi' ? '敏捷' : '智力'}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {activeHeroDef.skills.map((sk) => (
                <div
                  key={sk.key}
                  className="bg-[#382116] border border-[#684523] rounded-lg px-2.5 py-2"
                >
                  <div className="flex items-center justify-between text-xs font-black">
                    <span style={{ color: sk.color }}>
                      [{sk.key}] {sk.name}
                    </span>
                    <span className="text-[11px] text-[#BFA582] tabular-nums">
                      {sk.isPassive ? '被动' : `${sk.cooldown}s`}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#E9D9BE] mt-1 leading-snug">
                    {sk.description}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Right Column: Difficulty + Imperial Cipher */}
          <div className="lg:col-span-5 flex flex-col justify-between gap-3">
            <div className="bg-[#2A180F] border border-[#7E572C] rounded-xl p-3.5">
              <div className="flex items-center gap-1.5 text-xs font-black text-[#FFD452] mb-2">
                <Shield className="w-4 h-4" />
                战局难度
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(['casual', 'standard', 'hell'] as DifficultyId[]).map((d) => {
                  const cfg = DIFFICULTY_CONFIG[d];
                  const active = difficulty === d;
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() => onSelectDifficulty(d)}
                      className={`px-2 py-2 rounded-lg border-2 text-center cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#6A3B18] border-[#FFD452] text-[#FFF6DC]'
                          : 'bg-[#382116] border-[#5E3E1F] text-[#C8B28E] hover:border-[#A47943]'
                      }`}
                    >
                      <div className="text-xs font-black whitespace-nowrap">{cfg.name}</div>
                      <div className="text-[10px] opacity-85 mt-0.5 leading-tight">
                        {d === 'casual' ? '敌弱 72%' : d === 'standard' ? '标准平衡' : '双倍刺客'}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <form
              onSubmit={handleApplyCipher}
              className="bg-[#2A180F] border border-[#7E572C] rounded-xl p-3.5"
            >
              <label
                htmlFor="imperial-cipher"
                className="flex items-center justify-between text-xs font-black text-[#FFD452] mb-1.5"
              >
                <span className="flex items-center gap-1.5">
                  <KeyRound className="w-4 h-4" />
                  虎符密令（彩蛋指令）
                </span>
                {bonusGiftActive && (
                  <span className="text-[11px] text-[#4ADE80]">军饷已生效</span>
                )}
              </label>
              <div className="flex gap-2">
                <input
                  id="imperial-cipher"
                  type="text"
                  value={cipher}
                  onChange={(e) => setCipher(e.target.value)}
                  placeholder="长坂英雄尚在 / fazheng / beidiwang"
                  className="flex-1 min-w-0 bg-[#1B0F0A] border border-[#7E572C] rounded-lg px-2.5 py-1.5 text-xs text-[#FFF3D6] placeholder-[#8E7558] focus:outline-none focus:border-[#FFD452]"
                />
                <button
                  type="submit"
                  className="clash-btn-jade px-3.5 py-1.5 rounded-lg text-xs font-black cursor-pointer whitespace-nowrap shrink-0"
                >
                  验令
                </button>
              </div>
              {cipherMsg && (
                <p className="text-[11px] font-bold text-[#FDE047] mt-1.5">{cipherMsg}</p>
              )}
            </form>
          </div>
        </div>

        {/* Footer Primary CTA */}
        <div className="flex items-center justify-end gap-3 mt-5 pt-4 border-t border-[#8B6232]/60">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl bg-[#2A180F] border-2 border-[#7E572C] text-sm font-bold text-[#DFC8A2] hover:border-[#C89B54] cursor-pointer whitespace-nowrap"
          >
            返回
          </button>
          <button
            type="button"
            data-start="true"
            onClick={onConfirmStart}
            className="clash-btn-gold px-8 py-2.5 rounded-xl text-base font-black flex items-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <Swords className="w-5 h-5" />
            率 {activeHeroDef.name} 出征剑阁
          </button>
        </div>
      </div>
    </div>
  );
};
