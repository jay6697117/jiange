import React, { useEffect, useRef } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  FastForward,
  Flame,
  Hammer,
  MessageSquare,
  Pause,
  RotateCcw,
  Shield,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  HERO_DEFINITIONS,
  ITEMS,
  KONGMING_POS,
  MANDATE_CARDS,
  NPCS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  ZONE_WARPS,
} from '../engine/data';
import { GameState, HudSnapshot, NpcEntity, ZoneId } from '../engine/types';

interface GameHudProps {
  hud: HudSnapshot;
  stateRef: React.MutableRefObject<GameState | null>;
  muted: boolean;
  forgeOpen: boolean;
  onCastSkill: (idx: 0 | 1 | 2 | 3) => void;
  onCastMandate: (idx: 0 | 1 | 2) => void;
  onSwapBags: () => void;
  onClickBagSlot: (bagIdx: 0 | 1, slotIdx: number) => void;
  onMoveBagSlot: (bagIdx: 0 | 1, slotIdx: number) => void;
  onUseQuickConsumable: (itemId: string) => void;
  onWarp: (zone: ZoneId) => void;
  onCallWaveEarly: () => void;
  onCycleSpeed: () => void;
  onToggleForge: () => void;
  onOpenNpc: (npcId: NpcEntity['id']) => void;
  onToggleMute: () => void;
  onPause: () => void;
  onRestart: () => void;
  onMinimapClick: (worldX: number, worldY: number) => void;
}

export const GameHud: React.FC<GameHudProps> = ({
  hud,
  stateRef,
  muted,
  forgeOpen,
  onCastSkill,
  onCastMandate,
  onSwapBags,
  onClickBagSlot,
  onMoveBagSlot,
  onUseQuickConsumable,
  onWarp,
  onCallWaveEarly,
  onCycleSpeed,
  onToggleForge,
  onOpenNpc,
  onToggleMute,
  onPause,
  onRestart,
  onMinimapClick,
}) => {
  const miniCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const heroDef = HERO_DEFINITIONS[hud.hero.id];
  const nearbyNpc = hud.nearbyNpcId ? NPCS.find((n) => n.id === hud.nearbyNpcId) : null;

  // Render crisp live minimap whenever HUD snapshot updates (10Hz, decoupled from 60fps loop)
  useEffect(() => {
    const canvas = miniCanvasRef.current;
    const st = stateRef.current;
    if (!canvas || !st) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const sx = w / WORLD_WIDTH;
    const sy = h / WORLD_HEIGHT;

    // Stylized parchment-emerald Shu canyon minimap
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#3C6A3B');
    bg.addColorStop(1, '#2B4E2D');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // 4 sculpted wing plateaus
    ctx.fillStyle = '#6D9548';
    ctx.beginPath();
    ctx.roundRect(120 * sx, 220 * sy, 580 * sx, 560 * sy, 6);
    ctx.fill();
    ctx.fillStyle = '#B49160';
    ctx.beginPath();
    ctx.roundRect(140 * sx, 1090 * sy, 580 * sx, 480 * sy, 6);
    ctx.fill();
    ctx.fillStyle = '#3E7A6A';
    ctx.beginPath();
    ctx.roundRect(1680 * sx, 720 * sy, 640 * sx, 920 * sy, 6);
    ctx.fill();
    ctx.fillStyle = '#4B4566';
    ctx.beginPath();
    ctx.roundRect(1680 * sx, 140 * sy, 640 * sx, 500 * sy, 6);
    ctx.fill();

    // Mountain stream
    ctx.fillStyle = '#0EA5E9';
    ctx.beginPath();
    ctx.roundRect(1400 * sx, 1470 * sy, 290 * sx, 280 * sy, 8);
    ctx.fill();

    // Main Jiange sandstone pass
    ctx.fillStyle = '#D5BC90';
    ctx.fillRect(1080 * sx, 90 * sy, 240 * sx, 1340 * sy);
    ctx.fillStyle = '#25396B';
    ctx.fillRect(1060 * sx, 76 * sy, 280 * sx, 48 * sy);

    // Kongming jade altar beacon
    ctx.fillStyle = '#34D399';
    ctx.strokeStyle = '#ECFDF5';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(KONGMING_POS.x * sx, KONGMING_POS.y * sy, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Enemies
    for (const e of st.enemies) {
      if (e.dying) continue;
      ctx.fillStyle =
        e.policy === 'stealth_assassin'
          ? '#C084FC'
          : e.isWild
            ? '#F59E0B'
            : e.isBoss
              ? '#FF2222'
              : '#EF4444';
      const r = e.isBoss ? 4 : e.policy === 'stealth_assassin' ? 3.5 : 2.2;
      ctx.beginPath();
      ctx.arc(e.x * sx, e.y * sy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Live camera viewport frame
    const camW = Math.min(WORLD_WIDTH, window.innerWidth) * sx;
    const camH = Math.min(WORLD_HEIGHT, window.innerHeight) * sy;
    const vx = Math.max(0, Math.min(w - camW, st.cameraX * sx - camW / 2));
    const vy = Math.max(0, Math.min(h - camH, st.cameraY * sy - camH / 2));
    ctx.strokeStyle = 'rgba(255, 248, 210, 0.72)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(vx, vy, camW, camH);

    // Hero bright gold dot
    if (!st.hero.dead) {
      ctx.fillStyle = '#FDE047';
      ctx.strokeStyle = '#1C110A';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(st.hero.x * sx, st.hero.y * sy, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }, [hud, stateRef]);

  const handleMiniClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const wx = ((e.clientX - rect.left) / rect.width) * WORLD_WIDTH;
    const wy = ((e.clientY - rect.top) / rect.height) * WORLD_HEIGHT;
    onMinimapClick(wx, wy);
    e.currentTarget.blur();
  };

  const activeBagItems = hud.hero.bags[hud.hero.activeBag];
  const hasQuickItem = (id: string) =>
    hud.hero.bags[0].includes(id) || hud.hero.bags[1].includes(id);

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-2.5 sm:p-3">
      {/* TOP BAR CLUSTER */}
      <div className="flex items-start justify-between gap-2">
        {/* Top-Left Compact Quest Objective Tracker */}
        <div className="hidden md:flex flex-col gap-1 wood-panel rounded-xl px-3 py-2 pointer-events-auto max-w-[235px]">
          <div className="flex items-center justify-between text-[11px] font-black text-[#FFD452]">
            <span>剑阁战报 · 连斩 {hud.comboCount}</span>
            <span className="tabular-nums text-[#4ADE80]">斩敌 {hud.kills}</span>
          </div>
          <div className="text-[11px] text-[#E6D4B7] space-y-0.5 leading-tight">
            <div>
              {hud.quests.turtleEyeDone ? '✓ 黑市已开眼' : '· 杀白虎+玄武→找村长开眼'}
            </div>
            <div>
              {hud.quests.newCityOpened
                ? `✓ 孟达新城 Lv.${hud.quests.newCityLevel} 进贡中`
                : '· 第8波雅丹掉信→交孟达'}
            </div>
            <div>
              {hud.hero.hasExclusive ? '✓ 已铸就英雄专属神器' : '· 打心魔镜像→铸30级专属'}
            </div>
          </div>
        </div>

        {/* Top-Center Primary Wave & Kongming Vitality Plaque */}
        <div className="flex flex-col items-center gap-1.5 mx-auto">
          <div className="wood-panel rounded-xl px-3.5 py-2 pointer-events-auto flex flex-wrap items-center justify-center gap-3.5">
            {/* Wave Readout */}
            <div className="flex items-center gap-2">
              <div>
                <div className="text-[10px] font-bold text-[#DFC8A2] leading-none">
                  第 {hud.wave}/{hud.totalWaves} 波
                </div>
                <div className="text-sm font-black text-[#FFD452] leading-tight whitespace-nowrap">
                  {hud.waveName}
                </div>
              </div>
              {hud.waveState === 'countdown' && (
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onCallWaveEarly();
                  }}
                  className="clash-btn-crimson px-2.5 py-1 rounded-lg text-[11px] font-black tabular-nums cursor-pointer whitespace-nowrap"
                >
                  {Math.ceil(hud.waveTimer)}s · 提前宣战
                </button>
              )}
            </div>

            <div className="w-px h-7 bg-[#8B6232]/70 hidden sm:block" />

            {/* Kongming HP & Shield Bar */}
            <div className="min-w-[190px] sm:min-w-[230px]">
              <div className="flex items-center justify-between text-[11px] font-black mb-0.5">
                <span
                  className={`flex items-center gap-1 ${
                    hud.kongming.hurtAlert ? 'text-[#F87171]' : 'text-[#6EE7B7]'
                  }`}
                >
                  <Shield className="w-3.5 h-3.5" />
                  诸葛亮{hud.kongming.guanluBlessed ? ' · 天命' : ''}
                  {hud.kongming.invulnTimer > 0 && ' · 无敌'}
                </span>
                <span className="tabular-nums text-[#FFF3D6]">
                  {hud.kongming.hp}/{hud.kongming.maxHp}
                  {hud.kongming.shield > 0 ? ` (+${hud.kongming.shield})` : ''}
                </span>
              </div>
              <div className="h-3 rounded-full bg-[#1C100A] border border-[#8B6232] overflow-hidden p-0.5">
                <div
                  className="h-full rounded-full transition-all duration-150"
                  style={{
                    width: `${Math.max(0, Math.min(100, (hud.kongming.hp / hud.kongming.maxHp) * 100))}%`,
                    backgroundColor:
                      hud.kongming.invulnTimer > 0
                        ? '#FDE047'
                        : hud.kongming.hp / hud.kongming.maxHp < 0.35
                          ? '#EF4444'
                          : '#10B981',
                  }}
                />
              </div>
            </div>
          </div>

          {/* Active Wave Boss Bar */}
          {hud.activeBoss && (
            <div className="wood-panel rounded-xl px-4 py-1.5 min-w-[290px] sm:min-w-[380px] border-[#EF4444]">
              <div className="flex items-center justify-between text-xs font-black mb-1">
                <span className="text-[#FCA5A5]">
                  {hud.activeBoss.name} · {hud.activeBoss.title}
                </span>
                <span className="tabular-nums text-[#FFF3D6]">
                  {hud.activeBoss.hp.toLocaleString()} / {hud.activeBoss.maxHp.toLocaleString()}
                </span>
              </div>
              <div className="h-2.5 rounded-full bg-[#240B0B] border border-[#991B1B] overflow-hidden">
                <div
                  className="h-full bg-[#DC2626] transition-all duration-100"
                  style={{
                    width: `${Math.max(0, Math.min(100, (hud.activeBoss.hp / hud.activeBoss.maxHp) * 100))}%`,
                  }}
                />
              </div>
            </div>
          )}

          {/* Assassin Ambush Alert Strip */}
          {hud.assassinAlert && (
            <div className="px-3.5 py-1 rounded-lg bg-[#581C87] border-2 border-[#FDE047] text-xs font-black text-[#FFF3D6] flex items-center gap-1.5 shadow-lg">
              <AlertTriangle className="w-4 h-4 text-[#FDE047]" />
              警报：幽影刺客正沿密道偷袭孔明！按 [B] 回城或甩出 [Z] 玄武镇岳！
            </div>
          )}

          {/* Event Banners (Non-blocking) */}
          {hud.banners.slice(-1).map((b) => (
            <div
              key={b.id}
              className={`px-4 py-1.5 rounded-xl border-2 text-center shadow-lg ${
                b.tone === 'crimson'
                  ? 'bg-[#6F1616] border-[#FCA5A5]'
                  : b.tone === 'jade'
                    ? 'bg-[#124B36] border-[#6EE7B7]'
                    : b.tone === 'purple'
                      ? 'bg-[#43196B] border-[#D8B4FE]'
                      : 'bg-[#4F2D13] border-[#FFD452]'
              }`}
            >
              <div className="text-sm font-black text-[#FFF7DC]">{b.title}</div>
              <div className="text-[11px] text-[#F2E2C4]">{b.subtitle}</div>
            </div>
          ))}
        </div>

        {/* Top-Right Compact Utility Icons */}
        <div className="flex items-center gap-1.5 pointer-events-auto shrink-0">
          <button
            type="button"
            tabIndex={-1}
            aria-label={`切换倍速 当前 ${hud.timeScale}倍`}
            onClick={(e) => {
              e.currentTarget.blur();
              onCycleSpeed();
            }}
            className="wood-panel h-9 px-2.5 rounded-lg text-xs font-black text-[#FFD452] flex items-center gap-1 cursor-pointer hover:brightness-110 tabular-nums whitespace-nowrap"
          >
            <FastForward className="w-3.5 h-3.5" />
            {hud.timeScale}x
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label={muted ? '取消静音' : '静音'}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            className="wood-panel w-9 h-9 rounded-lg flex items-center justify-center text-[#F8EED8] hover:border-[#FFD452] cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4 text-[#F87171]" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label="暂停游戏"
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            className="wood-panel w-9 h-9 rounded-lg flex items-center justify-center text-[#F8EED8] hover:border-[#FFD452] cursor-pointer"
          >
            <Pause className="w-4 h-4" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label="重新开始"
            onClick={(e) => {
              e.currentTarget.blur();
              onRestart();
            }}
            className="wood-panel w-9 h-9 rounded-lg flex items-center justify-center text-[#F8EED8] hover:border-[#FFD452] cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* BOTTOM TACTICAL COMMAND DOCK */}
      <div className="flex items-end justify-between gap-2.5">
        {/* Bottom-Left: Live Minimap + 5-Zone Instant Warp Strip */}
        <div className="hidden sm:flex flex-col gap-1.5 wood-panel rounded-xl p-2 pointer-events-auto">
          <canvas
            ref={miniCanvasRef}
            width={168}
            height={118}
            onClick={handleMiniClick}
            title="点击沙盘小地图快速移动"
            className="rounded-lg border-2 border-[#7E572C] cursor-crosshair block"
          />
          <div className="grid grid-cols-5 gap-1">
            {(['jiange', 'village', 'beasts', 'newcity', 'tombs'] as ZoneId[]).map((z) => {
              const info = ZONE_WARPS[z];
              const isRecallCd = z === 'jiange' && hud.hero.recallCd > 0;
              return (
                <button
                  key={z}
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onWarp(z);
                  }}
                  title={`传送至${info.name} [${info.key}]`}
                  className="py-1 px-0.5 rounded bg-[#2B1910] border border-[#7E572C] hover:border-[#FFD452] text-[10px] font-black text-[#F8EED8] cursor-pointer leading-tight text-center"
                >
                  <div style={{ color: info.color }}>{info.short}</div>
                  <div className="text-[9px] text-[#BFA582] tabular-nums">
                    {isRecallCd ? `${hud.hero.recallCd.toFixed(0)}s` : info.key}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Bottom-Center: Hero Core Bar + QWER Skills + Dual-Bag [Tab] */}
        <div className="wood-panel rounded-2xl px-3 py-2.5 pointer-events-auto flex flex-col gap-2 mx-auto max-w-full">
          {/* Row 1: Hero Avatar + Vitality/Rage + Combat Stats + Quick Consumables */}
          <div className="flex items-center gap-3 flex-wrap justify-between">
            <div className="flex items-center gap-2.5">
              <div className="relative w-12 h-12 rounded-xl overflow-hidden border-2 border-[#FFD452] shrink-0 bg-[#2A170E]">
                <img
                  src={heroDef.portraitAsset}
                  alt={hud.hero.name}
                  referrerPolicy="no-referrer"
                  className={`w-full h-full object-cover ${hud.hero.dead ? 'grayscale brightness-50' : ''}`}
                />
                <span className="absolute bottom-0 right-0 px-1 bg-[#24160F] text-[10px] font-black text-[#FFD452] tabular-nums">
                  {hud.hero.level}
                </span>
              </div>
              <div className="min-w-[145px] space-y-1">
                <div className="flex items-center justify-between text-xs font-black">
                  <span className="text-[#FFF3D6] whitespace-nowrap">
                    {hud.hero.name}
                    {hud.hero.dead && (
                      <span className="ml-1 text-[#F87171] tabular-nums">
                        ({Math.ceil(hud.hero.respawnTimer)}s复活)
                      </span>
                    )}
                    {hud.hero.musouTimer > 0 && (
                      <span className="ml-1 text-[#FDE047]">无双中!</span>
                    )}
                  </span>
                  <span className="text-[11px] text-[#DFC8A2] tabular-nums">
                    攻{hud.hero.atk} · 甲{hud.hero.armor}
                  </span>
                </div>
                {/* HP Bar */}
                <div className="relative h-3 rounded-full bg-[#1C100A] border border-[#6E4B28] overflow-hidden">
                  <div
                    className="h-full bg-[#22C55E] transition-all duration-100"
                    style={{
                      width: `${Math.max(0, Math.min(100, (hud.hero.hp / hud.hero.maxHp) * 100))}%`,
                    }}
                  />
                  <span className="absolute inset-0 flex items-center justify-center text-[9px] font-black text-white tabular-nums drop-shadow">
                    {hud.hero.hp} / {hud.hero.maxHp}
                  </span>
                </div>
                {/* MP + Musou Rage split row */}
                <div className="grid grid-cols-2 gap-1.5">
                  <div className="relative h-2 rounded-full bg-[#1C100A] overflow-hidden">
                    <div
                      className="h-full bg-[#3B82F6]"
                      style={{
                        width: `${Math.max(0, Math.min(100, (hud.hero.mp / hud.hero.maxMp) * 100))}%`,
                      }}
                    />
                  </div>
                  <div className="relative h-2 rounded-full bg-[#1C100A] overflow-hidden" title="横扫八荒无双怒气">
                    <div
                      className="h-full bg-[#F59E0B]"
                      style={{ width: `${hud.hero.musouTimer > 0 ? 100 : hud.hero.rage}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Quick-Trigger Tactical Consumables (works even from sub-bag!) */}
            <div className="flex items-center gap-1.5">
              {[
                { id: 'hp_elixir', key: '1', label: '大还丹', color: '#EF4444' },
                { id: 'invuln_cloak', key: '2', label: '无敌衣', color: '#FBBF24' },
                { id: 'kongming_aegis', key: '3', label: '天盾符', color: '#38BDF8' },
              ].map((q) => {
                const owned = hasQuickItem(q.id);
                const cd = hud.hero.consumableCds[q.id] ?? 0;
                return (
                  <button
                    key={q.id}
                    type="button"
                    tabIndex={-1}
                    disabled={!owned || cd > 0}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onUseQuickConsumable(q.id);
                    }}
                    className={`relative px-2 py-1.5 rounded-lg border text-[10px] font-black cursor-pointer whitespace-nowrap ${
                      owned && cd <= 0
                        ? 'bg-[#2E1B11] border-[#C89B54] text-[#FFF3D6] hover:border-[#FFD452]'
                        : 'bg-[#1F120C] border-[#4A311D] text-[#7D664D] cursor-not-allowed'
                    }`}
                  >
                    <span style={{ color: owned ? q.color : '#6B5642' }}>[{q.key}]</span> {q.label}
                    {cd > 0 && (
                      <span className="ml-1 text-[#FDE047] tabular-nums">{cd.toFixed(0)}s</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Row 2: QWER Skills + Dual-Bag [Tab] 6-Slot Dock */}
          <div className="flex items-center gap-3 flex-wrap justify-between">
            {/* 4 Hero Skills */}
            <div className="flex items-center gap-1.5">
              {heroDef.skills.map((sk, idx) => {
                const cd = hud.hero.skillCooldowns[idx];
                const disabled = !!sk.isPassive || cd > 0 || hud.hero.mp < sk.manaCost || hud.hero.dead;
                return (
                  <button
                    key={sk.key}
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      if (!sk.isPassive) onCastSkill(idx as 0 | 1 | 2 | 3);
                    }}
                    title={`${sk.name}：${sk.description}`}
                    className={`relative min-w-[66px] h-[54px] rounded-xl border-2 flex flex-col items-center justify-center px-1.5 py-1 cursor-pointer transition-transform active:scale-95 ${
                      sk.isPassive
                        ? 'bg-[#281B12] border-[#6F5230] text-[#D8C29D]'
                        : disabled
                          ? 'bg-[#23140D] border-[#593B20] text-[#8E765A]'
                          : 'bg-[#3C2214] border-[#FFD452] text-[#FFF7DC] hover:brightness-110 shadow-[0_3px_0_#241208]'
                    }`}
                  >
                    <span
                      className="text-[10px] font-black leading-none"
                      style={{ color: sk.color }}
                    >
                      {idx === 1 ? '空格' : sk.key}
                    </span>
                    <span className="text-[11px] font-black leading-tight mt-0.5 whitespace-nowrap">
                      {sk.name.slice(0, 4)}
                    </span>
                    {!sk.isPassive ? (
                      <span className="text-[9px] text-[#93C5FD] tabular-nums leading-none mt-0.5">
                        {cd > 0 ? `${cd.toFixed(1)}s` : `${sk.manaCost}蓝`}
                      </span>
                    ) : (
                      <span className="text-[9px] text-[#A7F3D0] leading-none mt-0.5">被动</span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Dual-Bag [Tab] Swap Panel */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSwapBags();
                }}
                title="一键切换主战神装包与战术副包 [Tab]"
                className="px-2 py-1.5 rounded-lg bg-[#2B1910] border-2 border-[#C89B54] hover:border-[#FFD452] text-[10px] font-black text-[#FFD452] flex flex-col items-center justify-center cursor-pointer whitespace-nowrap"
              >
                <ArrowLeftRight className="w-3.5 h-3.5 mb-0.5" />
                <span>{hud.hero.activeBag === 0 ? '主战包' : '战术包'}</span>
                <span className="text-[9px] text-[#DFC8A2]">[Tab]</span>
              </button>

              <div className="grid grid-cols-6 gap-1">
                {activeBagItems.map((itemId, sIdx) => {
                  const item = itemId ? ITEMS[itemId] : null;
                  const cd = itemId ? (hud.hero.consumableCds[itemId] ?? 0) : 0;
                  return (
                    <button
                      key={sIdx}
                      type="button"
                      tabIndex={-1}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onClickBagSlot(hud.hero.activeBag, sIdx);
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        onMoveBagSlot(hud.hero.activeBag, sIdx);
                      }}
                      title={
                        item
                          ? `${item.name}：${item.description}（右键移至另一背包）`
                          : '空装备格'
                      }
                      className="relative w-10 h-10 rounded-lg border-2 border-[#6E4B28] bg-[#21130C] flex flex-col items-center justify-center cursor-pointer hover:border-[#FFD452]"
                    >
                      {item ? (
                        <>
                          <span
                            className="w-7 h-7 rounded flex items-center justify-center text-xs font-black text-[#1E120B]"
                            style={{ backgroundColor: item.iconColor }}
                          >
                            {item.iconGlyph}
                          </span>
                          {cd > 0 && (
                            <span className="absolute inset-0 bg-black/70 rounded flex items-center justify-center text-[10px] font-black text-[#FDE047] tabular-nums">
                              {cd.toFixed(0)}
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="text-[10px] text-[#5B4028]">{sIdx + 1}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Bottom-Right: Gold/Wood + Forge/NPC Buttons + Clash Mandate Cards */}
        <div className="flex flex-col items-end gap-1.5 pointer-events-auto">
          {/* Context NPC Prompt + Forge Toggle + Gold/Wood */}
          <div className="flex items-center gap-1.5">
            {nearbyNpc && (
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onOpenNpc(nearbyNpc.id);
                }}
                className="clash-btn-jade px-3 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                [G] {nearbyNpc.name}
              </button>
            )}
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleForge();
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                forgeOpen ? 'clash-btn-crimson' : 'clash-btn-gold'
              }`}
            >
              <Hammer className="w-3.5 h-3.5" />
              [F] 铸造军需
            </button>
          </div>

          <div className="wood-panel rounded-xl p-2 flex flex-col gap-1.5">
            {/* Gold & Wood + Elixir Pearls */}
            <div className="flex items-center justify-between gap-3 px-1 text-xs font-black tabular-nums">
              <span className="text-[#FDE047]">金 {hud.gold}</span>
              <span className="text-[#6EE7B7]">木 {hud.wood}</span>
              <span className="text-[#38BDF8] flex items-center gap-0.5">
                <Flame className="w-3.5 h-3.5 text-[#38BDF8]" />
                军令 {Math.floor(hud.elixir)}/{hud.maxElixir}
              </span>
            </div>

            {/* Elixir Progress Bar */}
            <div className="h-2 rounded-full bg-[#1C100A] border border-[#6E4B28] overflow-hidden">
              <div
                className="h-full bg-[#0EA5E9] transition-all duration-100"
                style={{ width: `${(hud.elixir / hud.maxElixir) * 100}%` }}
              />
            </div>

            {/* 3 Clash-Style Tactile Mandate Cards [Z] [X] [C] */}
            <div className="grid grid-cols-3 gap-1.5">
              {hud.mandateHand.map((cardId, idx) => {
                const card = MANDATE_CARDS[cardId];
                const cd = hud.mandateCds[cardId] ?? 0;
                const ready = hud.elixir >= card.cost && cd <= 0;
                const hotkey = idx === 0 ? 'Z' : idx === 1 ? 'X' : 'C';
                return (
                  <button
                    key={`${cardId}_${idx}`}
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onCastMandate(idx as 0 | 1 | 2);
                    }}
                    title={`${card.name}（消耗 ${card.cost} 军令）：${card.shortEffect}`}
                    className={`relative w-[86px] rounded-xl p-1.5 border-2 text-center transition-transform cursor-pointer ${
                      ready
                        ? 'bg-[#3C2214] border-[#FFD452] hover:-translate-y-1 shadow-[0_4px_0_#241208]'
                        : 'bg-[#22130C] border-[#593B20] opacity-65 cursor-not-allowed'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[10px] font-black leading-none">
                      <span className="text-[#E6D5B8]">[{hotkey}]</span>
                      <span
                        className="px-1.5 py-0.5 rounded text-[#091826] tabular-nums"
                        style={{ backgroundColor: ready ? '#38BDF8' : '#64748B' }}
                      >
                        {card.cost}
                      </span>
                    </div>
                    <div
                      className="text-[11px] font-black mt-1 leading-tight whitespace-nowrap"
                      style={{ color: card.color }}
                    >
                      {card.name}
                    </div>
                    <div className="text-[9px] text-[#DFC8A2] mt-0.5 whitespace-nowrap">
                      {cd > 0
                        ? `冷却 ${cd.toFixed(0)}s`
                        : card.id === 'xuanwu_taunt'
                          ? '召唤嘲讽石灵'
                          : card.id === 'fire_barrels'
                            ? '范围烈焰灼烧'
                            : card.id === 'wooden_ox'
                              ? '修城回血增金'
                              : card.id === 'swift_march'
                                ? '全速攻速狂飙'
                                : '天雷破魔眩晕'}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
