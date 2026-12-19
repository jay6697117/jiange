import { SquadPicker, type SquadChoice } from './Squad';
import React, { useEffect } from 'react';
import { BookOpen, Swords, Users } from 'lucide-react';
import { DIFFICULTY_CONFIG, HERO_DEFINITIONS, SKILL_KEYS } from '../engine/data';
import { DifficultyId, HeroId } from '../engine/types';
import { GAME_ASSETS } from '../game/assets';

interface TitleScreenProps extends SquadChoice {
  selectedHero: HeroId;
  difficulty: DifficultyId;
  disabled: boolean;
  onStartGame: () => void;
  onOpenHeroSelect: () => void;
  onOpenCodex: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  botCount,
  onBotCount,
  selectedHero,
  difficulty,
  onStartGame,
  disabled,
  onOpenHeroSelect,
  onOpenCodex,
}) => {
  const hero = HERO_DEFINITIONS[selectedHero];
  const diff = DIFFICULTY_CONFIG[difficulty];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (disabled || e.repeat || e.defaultPrevented || e.isComposing ||
          (e.target !== document.body && e.target !== document.documentElement)) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onStartGame();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onStartGame, disabled]);

  return (
    <div inert={disabled} className="relative w-full h-full overflow-y-auto bg-[#24160F]">
      {/* Full-bleed Nano Banana 3 Jiange Pass Tabletop Diorama Key Art */}
      <img
        src={GAME_ASSETS.titleDiorama}
        alt="守卫剑阁横扫八荒立体卡通演武沙盘"
        referrerPolicy="no-referrer"
        className="absolute inset-0 w-full h-full object-cover object-bottom"
      />

      {/* Measured subtle vignette for crisp readability without covering the miniature fortress */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(180deg, rgba(36,22,15,0.48) 0%, rgba(36,22,15,0.12) 38%, rgba(36,22,15,0.12) 74%, rgba(24,14,8,0.82) 100%)',
        }}
      />

      {/* Top Negative-Space Title Lockup (occupies calm golden sky upper 38%) */}
      <div className="title-stage relative z-10 flex flex-col items-center justify-between min-h-full gap-6 px-3 sm:px-6 pt-7 pb-5">
        <div className="flex flex-col items-center text-center w-full max-w-2xl">
          {/* Sculpted inline SVG Crest + Carved Bronze Title Emblem */}
          <div className="flex items-center justify-center gap-2 sm:gap-4 mb-1 w-full">
            <img
              src={GAME_ASSETS.emblemCrest}
              alt="剑阁五灵虎符徽章"
              referrerPolicy="no-referrer"
              className="w-12 h-12 sm:w-16 sm:h-16 shrink-0 rounded-full border-3 border-[#F5B027] shadow-[0_5px_14px_rgba(20,10,4,0.75)] object-cover"
            />
            <svg
              viewBox="0 0 460 112"
              className="min-w-0 w-[330px] sm:w-[440px] h-auto drop-shadow-[0_6px_12px_rgba(20,10,4,0.75)]"
              role="img"
              aria-label="守卫剑阁：横扫八荒"
            >
              <defs>
                <linearGradient id="goldPlaqueText" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#FFF7CC" />
                  <stop offset="48%" stopColor="#FFD147" />
                  <stop offset="100%" stopColor="#D97B0C" />
                </linearGradient>
                <linearGradient id="jadeSub" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#6EE7B7" />
                  <stop offset="50%" stopColor="#FDE68A" />
                  <stop offset="100%" stopColor="#6EE7B7" />
                </linearGradient>
              </defs>
              {/* Decorative bronze bracket flourishes */}
              <path
                d="M28 96 L432 96"
                stroke="#F5B027"
                strokeWidth="3"
                strokeLinecap="round"
                opacity="0.85"
              />
              <circle cx="28" cy="96" r="4" fill="#FDE047" />
              <circle cx="432" cy="96" r="4" fill="#FDE047" />
              <text
                x="230"
                y="62"
                textAnchor="middle"
                fill="url(#goldPlaqueText)"
                stroke="#2A160C"
                strokeWidth="9"
                paintOrder="stroke fill"
                style={{ fontFamily: '"Ma Shan Zheng", "Noto Sans SC", serif', fontSize: '60px', fontWeight: 900 }}
              >
                守卫剑阁
              </text>
              <text
                x="230"
                y="90"
                textAnchor="middle"
                fill="url(#jadeSub)"
                stroke="#2A160C"
                strokeWidth="5"
                paintOrder="stroke fill"
                style={{ fontFamily: '"Noto Sans SC", sans-serif', fontSize: '21px', fontWeight: 900, letterSpacing: '0.28em' }}
              >
                横 扫 八 荒
              </text>
            </svg>
          </div>

          <p className="text-sm font-bold text-[#FFF3D6] text-stroke-sm">
            当前出战：{hero.name}（{hero.title}） · 难度：{diff.name}
          </p>
        </div>

        {/* Bottom Action Cluster (<= 3 actions, cleanly leaving center fortress untouched!) */}
        <div className="flex flex-col items-center gap-3 w-full max-w-4xl">
          <SquadPicker botCount={botCount} onBotCount={onBotCount} />
          <div className="title-actions flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              data-start="true"
              onClick={onStartGame}
              className="clash-btn-gold px-9 py-3.5 rounded-xl text-xl font-black tracking-wider flex items-center gap-2.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Swords className="w-6 h-6" />
              开始征战
            </button>

            <button
              type="button"
              data-guard-click
              onClick={onOpenHeroSelect}
              className="clash-btn-jade px-4 sm:px-6 py-3.5 rounded-xl text-base font-bold flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Users className="w-5 h-5" />
              武将与密令
            </button>

            <button
              type="button"
              data-guard-click
              onClick={onOpenCodex}
              className="wood-panel px-4 sm:px-5 py-3.5 rounded-xl text-base font-bold text-[#F8EED8] hover:brightness-110 transition-transform active:translate-y-0.5 flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
            >
              <BookOpen className="w-5 h-5 text-[#F5B027]" />
              八荒图鉴
            </button>
          </div>

          {/* Single flat borderless control hint line */}
          <p className="text-sm font-medium text-[#EBDCC1]/95 tracking-wide text-center text-stroke-sm">
            <span className="block sm:hidden">拖动行走 · 点敌锁定 · 地图传送</span>
            <span className="hidden sm:inline">WASD/右键移动 · {Object.values(SKILL_KEYS).join(' · ')} · Tab 切包 · ZXC 军令 · F 铸造 · B 回城 · P 暂停</span>
          </p>
        </div>
      </div>
    </div>
  );
};
