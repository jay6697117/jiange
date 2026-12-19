import React, { useEffect, useRef } from 'react';
import {
  ArrowLeftRight, Backpack, Coins, Crown, Droplets, Flame, Hammer, HeartPulse, House,
  Map, MessageSquare, Move, Pause, RotateCcw, Shield, ShieldCheck, ShieldHalf,
  Sparkles, Swords, TreePine, Volume2, VolumeX, Wind, X, Zap,
} from 'lucide-react';
import {
  HERO_DEFINITIONS, ITEMS, KONGMING_POS, MANDATE_CARDS, NPCS, SKILL_KEYS, WAVES,
  WORLD_HEIGHT, WORLD_WIDTH, ZONE_WARPS,
} from '../engine/data';
import { mandateReserve, normalizeElixir } from '../engine/mandates';
import { earlyBonus } from '../engine/opening';
import { skillDescription } from './skillDescription';
import type { GameState, HudSnapshot, MandateCardId, NpcEntity, ZoneId } from '../engine/types';
import { GAME_ASSETS } from '../game/assets';
import { CLEANSE_KEY, MANDATE_KEYS, MANDATE_RESERVE_KEY } from '../game/keys';
import { getCamera, getViewport, RESERVE_HEIGHT, unproject } from '../game/viewport';

export type HudDrawer = 'map' | 'bag' | null;


interface GameHudProps {
  hud: HudSnapshot;
  stateRef: React.MutableRefObject<GameState | null>;
  muted: boolean;
  forgeOpen: boolean;
  drawer: HudDrawer;
  onDrawerChange: (drawer: HudDrawer) => void;
  moveOnly: boolean;
  onMoveToggle: () => void;
  notices: Record<string, string>;
  onCastSkill: (idx: 0 | 1 | 2 | 3) => void;
  onCastMandate: (idx: 0 | 1 | 2, version: number) => void;
  onSelectReserve: (choice: 0 | 1, version: number) => void;
  onOpeningOrder: (choice: 'hero' | 'tower') => void;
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

function OxCart({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 8h12l-1.5 6h-9zM5 8V5h6v3M4 14h11l2-9 3 1 2 5-2 1-3-3m-1-6 1 2 4-2" />
      <circle cx="8" cy="17" r="3.5" />
      <path d="m17 11-1 6-2 3m3-6 3 6" />
    </svg>
  );
}

const skillIcons = [Swords, Sparkles, ShieldHalf, Crown];
const cardIcons = {
  xuanwu_taunt: ShieldCheck, fire_barrels: Flame, wooden_ox: OxCart,
  swift_march: Wind, sky_thunder: Zap,
};
const quickItems = [
  { id: 'hp_elixir', key: '1', label: '大还丹', icon: HeartPulse },
  { id: 'invuln_cloak', key: '2', label: '无敌衣', icon: Shield },
  { id: 'kongming_aegis', key: '3', label: '天盾符', icon: ShieldCheck },
];
const cleanseItemId = 'sun_moon_wheel';
const zones = Object.keys(ZONE_WARPS) as ZoneId[];
const openingFeedbackNames = {
  assassin_rescue: '拦下偷袭',
  boss_interrupt: '打断读条',
  boss_quick_kill: '速破首领',
};

function cooldownText(seconds: number): string {
  return seconds > 0 ? `${Math.ceil(seconds * 10) / 10}秒` : '就绪';
}

function Gauge({ value, max, color }: { value: number; max: number; color: string }) {
  return (
    <div className="battle-gauge">
      <div style={{ width: Math.min(100, Math.max(0, 100 * value / max)) + '%', background: color }} />
    </div>
  );
}

const bossBriefing = {
  whirlwind: ['华雄 · 旋风', '近身起旋，先退'],
  thunder_storm: ['张角 · 双雷', '二雷重新锁定'],
  poison_nova: ['雅丹 · 毒阵', '连伤三次，出圈'],
  iron_charge: ['曹真 · 铁骑', '冲锋时向侧面闪'],
  meteor_silence: ['司马懿 · 封技', '日月轮可解封'],
  bahuang_cataclysm: ['吕布 · 八荒', '先避内圈再回身'],
} as const;

function CommandBar({ hud, onCallWaveEarly, muted, onCycleSpeed, onToggleMute, onPause, onRestart, notices }: GameHudProps) {
  const { kongming, activeBoss, assassinAlert } = hud;
  const banner = hud.banners.at(-1);
  const danger = kongming.hurtAlert || assassinAlert;
  const warning = [kongming.hurtAlert && '孔明遇袭', assassinAlert && '刺客偷袭'].filter(Boolean).join(' · ');
  const utilityNotice = notices.npc || notices['skill-2'] || notices['item-' + cleanseItemId]
    || quickItems.map(item => notices['item-' + item.id]).find(Boolean);
  const boss = WAVES[hud.wave - 1]?.boss;
  const tactic = boss && (hud.waveState === 'countdown' || activeBoss) ? bossBriefing[boss.skillType] : null;
  const headline = utilityNotice || banner?.title || tactic?.[0];
  let phaseTip: string | undefined;
  if (activeBoss?.stage === 2 && boss?.skillType === 'bahuang_cataclysm') phaseTip = '避开外环';
  if (activeBoss?.stage === 2 && boss?.skillType === 'thunder_storm') phaseTip = '二雷已锁定';
  if (activeBoss?.betweenStages) phaseTip = '可用天雷断二段';
  const instruction = phaseTip || (danger ? utilityNotice || '按 B 回城驰援'
    : banner?.subtitle || tactic?.[1] || '拖动行走 · 点敌锁定');
  const bossHealth = activeBoss && Math.ceil(activeBoss.hp * 100 / activeBoss.maxHp);
  return (
    <header className="command-bar battle-ink">
      <div className="army-wave">
        <img src={GAME_ASSETS.emblemCrest} alt="" />
        <div>
          <strong aria-label={`第 ${hud.wave} 波，共 ${hud.totalWaves} 波`}>
            <span>第 </span>{hud.wave}/{hud.totalWaves}<span> 波</span>
          </strong>
          <div title={hud.waveName}>{hud.waveName.split('·').at(-1)?.trim()}</div>
        </div>
      </div>
      <div className="army-health" title={`孔明生命 ${kongming.hp}/${kongming.maxHp} · 盾 ${kongming.shield} · 甲 ${kongming.armor}`}>
        <div className="army-vitality">
          <strong className={kongming.hurtAlert ? 'text-red-300' : 'text-emerald-200'}>
            {kongming.invulnTimer > 0 ? '无敌' : '孔明'}
            {kongming.guanluBlessed && <span className="army-wide"> · 天命</span>}
          </strong>
          <span>{kongming.hp}<span className="army-wide">/{kongming.maxHp}</span></span>
          {kongming.shield > 0 && <span className="text-sky-200 flex items-center"><Shield size={14} />{kongming.shield}</span>}
        </div>
        <Gauge value={kongming.hp} max={kongming.maxHp} color={kongming.invulnTimer > 0 ? '#FDE047' : kongming.hp / kongming.maxHp < .35 ? '#EF4444' : '#33CEA0'} />
      </div>
      {hud.waveState === 'countdown' ? (
        <button key={hud.wave} data-guard-click type="button" className="army-call" onClick={onCallWaveEarly}>
          <strong>{Math.ceil(hud.waveTimer)}s</strong>
          提前宣战
        </button>
      ) : activeBoss ? (
        <div className="army-boss" title={`${activeBoss.name} · ${activeBoss.title} · ${activeBoss.hp}/${activeBoss.maxHp}`}>
          <strong>{activeBoss.name.split('·').at(-1)?.trim()}</strong>
          <div>{activeBoss.magicImmune ? '魔免 ' : ''}{bossHealth}%</div>
          <Gauge value={activeBoss.hp} max={activeBoss.maxHp} color="#fd6653" />
        </div>
      ) : (
        <div className="army-count">斩敌 {hud.kills}<br />连斩 {hud.comboCount}</div>
      )}
      <div className="army-news" data-danger={danger} title={danger ? warning : banner?.subtitle}>
        <strong>{danger ? warning : headline || '守住孔明，击退魏军'}</strong>
        <div>{instruction}</div>
      </div>
      <div className="army-tools">
        <button type="button" aria-label={`切换倍速 当前 ${hud.timeScale}倍`} onClick={onCycleSpeed}>{hud.timeScale}x</button>
        <button type="button" aria-label={muted ? '取消静音' : '静音'} onClick={onToggleMute}>
          {muted ? <VolumeX /> : <Volume2 />}
        </button>
        <button type="button" data-guard-click aria-label="重新开始" onClick={onRestart}><RotateCcw /></button>
      </div>
      <button type="button" data-guard-click className="army-pause" aria-label="暂停游戏" onClick={onPause}><Pause /></button>
    </header>
  );
}

function HeroVitals({ hero }: { hero: HudSnapshot['hero'] }) {
  return (
    <div className="hero-vitals" title={`${hero.name} · 生命 ${hero.hp}/${hero.maxHp} · 法力 ${hero.mp}/${hero.maxMp} · 怒气 ${Math.floor(hero.rage)}%`}>
      <div className="hero-portrait">
        <img src={HERO_DEFINITIONS[hero.id].portraitAsset} alt={hero.name} className={hero.dead ? 'grayscale' : ''} />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex justify-between items-center">
          {hero.silenceTimer > 0 && !hero.dead
            ? <strong className="hero-silenced">沉默 {cooldownText(hero.silenceTimer)}</strong>
            : <strong>{hero.dead ? `${Math.ceil(hero.respawnTimer)}s 复活` : hero.musouTimer > 0 ? '无双中' : hero.name}</strong>}
          <span className="text-amber-200">{hero.level}级</span>
        </div>
        <Gauge value={hero.hp} max={hero.maxHp} color="#61d091" />
        <div className="grid grid-cols-2 gap-1">
          <Gauge value={hero.mp} max={hero.maxMp} color="#6fb8ff" />
          <Gauge value={hero.musouTimer > 0 ? 100 : hero.rage} max={100} color="#ffaf49" />
        </div>
      </div>
    </div>
  );
}

function CleanseButton({ hud: { hero }, notices, onUseQuickConsumable }: GameHudProps) {
  const cd = hero.consumableCds[cleanseItemId] ?? 0;
  const action = 'item-' + cleanseItemId;
  const label = cd > 0 ? `${Math.ceil(cd)}s` : '净化';
  return (
    <button type="button" className="cleanse-key" data-action={action}
      data-notice={!!notices[action]} data-dim={cd > 0 || hero.dead}
      aria-label={`日月轮净化 [${CLEANSE_KEY}]${cd > 0 ? '，冷却 ' + cooldownText(cd) : ''}`}
      title={ITEMS[cleanseItemId].description} onClick={() => onUseQuickConsumable(cleanseItemId)}>
      {CLEANSE_KEY} · {label}
    </button>
  );
}

function QuickItems(props: GameHudProps) {
  const { hud: { hero }, onUseQuickConsumable, notices } = props;
  const hasCleanse = hero.bags.some(bag => bag.includes(cleanseItemId));
  return (
    <div className="quick-items" data-cleanse={hasCleanse}>
      {quickItems.map(({ id, key, label, icon: Icon }) => {
        const owned = hero.bags.some(bag => bag.includes(id));
        const cd = hero.consumableCds[id] ?? 0;
        const action = 'item-' + id;
        return (
          <button key={id} type="button" data-action={action} data-notice={!!notices[action]} data-dim={!owned || cd > 0}
            title={ITEMS[id].description} onClick={() => onUseQuickConsumable(id)}>
            <span className="flex gap-1 items-center"><Icon size={16} />{key}</span>
            {cd > 0 ? Math.ceil(cd) + 's' : label}
          </button>
        );
      })}
      {hasCleanse && <CleanseButton {...props} />}
    </div>
  );
}

function CommandDock(props: GameHudProps) {
  const { hud, onCastSkill, onCastMandate, moveOnly, onMoveToggle, onWarp, onDrawerChange,
    onOpenNpc, onToggleForge, forgeOpen, notices } = props;
  const { hero, nearbyNpcId } = hud;
  const heroDef = HERO_DEFINITIONS[hero.id];
  const nearbyNpc = NPCS.find(n => n.id === nearbyNpcId);
  const passive = heroDef.skills[2];
  const elixir = normalizeElixir(hud.elixir);
  const hasCleanse = hero.bags.some(bag => bag.includes(cleanseItemId));
  return (
    <div className="command-dock">
      <div className="battle-ink flank-left" />
      <div className="battle-ink flank-right" />
      <HeroVitals hero={hero} />
      <div className="purse">
        <div className="flex items-center justify-between gap-1">
          <span className="flex items-center text-amber-200"><Coins size={16} aria-label="金" />{hud.gold}</span>
          <span className="flex items-center text-emerald-200"><TreePine size={16} aria-label="木" />{hud.wood}</span>
        </div>
        <div className="flex items-center text-sky-200 gap-1">
          <Droplets size={15} />军令 {Math.floor(elixir)}/{hud.maxElixir}
          <Gauge value={elixir} max={hud.maxElixir} color="#60cdf8" />
        </div>
      </div>
      <div className="hero-detail">
        <span>攻 {hero.atk} · 甲 {hero.armor}</span>
        <span title={passive.description}>{notices['skill-2'] || SKILL_KEYS.E + ' · ' + passive.name}</span>
      </div>
      <div className="army-nav">
        <button data-guard-click type="button" onClick={() => onDrawerChange('map')} aria-label="地图与任务"><Map />地图</button>
        <button data-guard-click type="button" onClick={() => onDrawerChange('bag')} aria-label="背包与道具"><Backpack />背包</button>
        {hasCleanse && <CleanseButton {...props} />}
      </div>
      <div className="army-ops">
        <button data-guard-click type="button" onClick={onToggleForge} aria-label="[F] 铸造军需" aria-expanded={forgeOpen}>
          <Hammer />铸造
        </button>
        <button data-guard-click type="button" disabled={!nearbyNpc} aria-label={nearbyNpc ? '[G] ' + nearbyNpc.name : '附近无人物'}
          title={nearbyNpc?.title} onClick={() => nearbyNpc && onOpenNpc(nearbyNpc.id)}>
          <MessageSquare />{nearbyNpc ? nearbyNpc.name.slice(-2) : '交谈'}
        </button>
      </div>
      <QuickItems {...props} />
      <div className="battle-skills">
        {([0, 1, 3] as const).map(idx => {
          const skill = heroDef.skills[idx];
          const Icon = skillIcons[idx];
          const cd = hero.skillCooldowns[idx];
          const action = 'skill-' + idx;
          const notice = notices[action];
          return (
            <button key={skill.key} type="button" data-action={action} data-notice={!!notice}
              data-dim={cd > 0 || hero.mp < skill.manaCost || hero.dead || hero.silenceTimer > 0}
              title={`${skill.name}：${skillDescription(hud.hero.id, hud.difficulty, idx)}`} style={{ '--tone': skill.color } as React.CSSProperties}
              onClick={() => onCastSkill(idx)}>
              <Icon className="action-art" />
              <span className="action-meta">
                <kbd>{SKILL_KEYS[skill.key]}</kbd>
                <span>{cd > 0
                  ? <><span className="short-cd">{Math.ceil(cd)}s</span><span className="full-cd">{Math.ceil(cd * 10) / 10}s</span></>
                  : <>{skill.manaCost}<span className="mana-unit">蓝</span></>}</span>
              </span>
              <strong>{notice || skill.name}</strong>
            </button>
          );
        })}
      </div>
      <div className="battle-cards">
        {MANDATE_KEYS.map((key, idx) => {
          const card = MANDATE_CARDS[hud.mandateHand[idx]];
          const Icon = cardIcons[card.id];
          const cd = hud.mandateCds[card.id] ?? 0;
          const action = 'mandate-' + idx;
          const notice = notices[action];
          return (
            <button key={`${hud.mandateVersion}-${key}`} type="button" data-action={action} data-notice={!!notice}
              data-dim={elixir < card.cost || cd > 0} title={`${card.name}（消耗 ${card.cost} 军令）：${card.shortEffect}`}
              style={{ '--tone': card.color } as React.CSSProperties}
              onClick={() => onCastMandate(idx as 0 | 1 | 2, hud.mandateVersion)}>
              <Icon className="action-art" />
              <span className="action-meta">
                <kbd>{key}</kbd>
                <span>{cd > 0 ? Math.ceil(cd * 10) / 10 + 's' : card.cost + '费'}</span>
              </span>
              <strong>{notice || card.name}</strong>
            </button>
          );
        })}
      </div>
      <button type="button" data-move-only aria-pressed={moveOnly} aria-label="只移动"
        title="点亮后再点地面，只移动，不选敌或交谈" className="move-key" onClick={onMoveToggle}>
        <Move />{moveOnly ? '点地行走' : '移动'}
      </button>
      <div className="recall-tools">
        <button type="button" className="recall-key" aria-label="回城救援 [B]" onClick={() => onWarp('jiange')}>
          <House />{hero.recallCd > 0 ? Math.ceil(hero.recallCd) + 's' : '回城'}
        </button>
        {hasCleanse && <CleanseButton {...props} />}
      </div>
    </div>
  );
}

function MandateReserve({ hud, onSelectReserve }: GameHudProps) {
  const reserve = mandateReserve(hud.mandateHand);
  return (
    <div className="mandate-reserve battle-ink" role="group" aria-label={`下一张军令候补，按 ${MANDATE_RESERVE_KEY} 切换`}>
      {([0, 1] as const).map(choice => {
        const card = MANDATE_CARDS[reserve[choice]];
        const selected = hud.mandateChoice === choice;
        const cooldown = cooldownText(hud.mandateCds[card.id] ?? 0);
        return (
          <button
            key={`${hud.mandateVersion}-${choice}`} type="button" data-action={`reserve-${choice}`}
            aria-pressed={selected} aria-label={`${selected ? '下张' : '候补'} ${card.name}，${card.cost}费，${cooldown}`}
            title={`下次出牌后补入这张军令，按 ${MANDATE_RESERVE_KEY} 切换。 ${card.shortEffect}`}
            onClick={() => onSelectReserve(choice, hud.mandateVersion)}
          >
            <strong>{card.name}</strong>
            <span>{selected ? `下张 · ${MANDATE_RESERVE_KEY}` : '候补'} · {card.cost}费 · {cooldown}</span>
          </button>
        );
      })}
    </div>
  );
}

function mandateBrief(hud: HudSnapshot, id: MandateCardId, name: string): string {
  const slot = hud.mandateHand.indexOf(id);
  if (slot < 0) {
    return mandateReserve(hud.mandateHand)[hud.mandateChoice] === id
      ? `${name}已选，先出一张军令`
      : `点选${name}作为下张军令`;
  }
  const cost = MANDATE_CARDS[id].cost;
  const cd = hud.mandateCds[id] ?? 0;
  const affordable = normalizeElixir(hud.elixir) >= cost;
  const status = cd > 0 ? cooldownText(cd) : affordable ? '就绪' : '军令不足';
  return `${name} ${MANDATE_KEYS[slot]} · ${cost}费 · ${status}${cd > 0 && !affordable ? ' · 军令不足' : ''}`;
}

function OpeningReport({ hud }: Pick<GameHudProps, 'hud'>) {
  const event = hud.openingFeedback;
  return (
    <>
      {hud.openingChoice === 'tower' && <p>左箭塔升至2级 · 首分钟实杀 <strong>{hud.openingTowerKills}</strong></p>}
      {hud.openingChoice === 'hero' && hud.wave === 1 && <p>已迎敌 · 向北拦截斥候</p>}
      {event && <p title={event.sourceName + ' → ' + event.targetName}>{event.sourceName} · {openingFeedbackNames[event.kind]}{event.targetName}</p>}
    </>
  );
}

function TacticalBriefing({ hud, notices, onOpeningOrder }: GameHudProps) {
  const bossPrep = hud.waveState === 'countdown' && Boolean(WAVES[hud.wave - 1]?.boss);
  const xuanwuWarning = bossPrep || hud.assassinAlert || hud.kongming.hurtAlert;
  if (hud.openingAvailable) {
    return (
      <section className="tactical-briefing battle-ink" aria-label="首波开局指令">
        <p role="status">{notices.opening || `立即开战 · 余 ${Math.ceil(hud.waveTimer)}秒 · 奖 ${earlyBonus(hud.waveTimer)}金`}</p>
        <div className="opening-orders">
          <button type="button" data-guard-click data-opening-order="hero" onClick={() => onOpeningOrder('hero')}>
            <strong>迎敌</strong><span>亲自承伤抢时间</span>
          </button>
          <button type="button" data-guard-click data-opening-order="tower" disabled={!hud.openingTowerReady}
            title="投资箭塔护后路，花450金与4木升级左箭塔" onClick={() => onOpeningOrder('tower')}>
            <strong>守城</strong><span>450金4木升左塔</span>
          </button>
        </div>
      </section>
    );
  }
  const showReport = hud.wave === 1 || hud.elapsed <= 180;
  return (
    <section className="tactical-briefing tactical-report" aria-label="战况">
      {bossPrep && <p data-mandate-brief="sky_thunder">{mandateBrief(hud, 'sky_thunder', '天雷')}</p>}
      {xuanwuWarning && <p data-mandate-brief="xuanwu_taunt">{mandateBrief(hud, 'xuanwu_taunt', '玄武')}</p>}
      {showReport && <OpeningReport hud={hud} />}
      {!showReport && !xuanwuWarning && hud.waveState === 'countdown' && hud.gold >= 10000 &&
        hud.towers.every(t => t.level === t.maxLevel) &&
        <p>四塔已满级 · 4750金买5本力量书增血</p>}
      {notices.opening && <p role="status">{notices.opening}</p>}
    </section>
  );
}

function BattleMap({ hud, stateRef, onMinimapClick, onWarp }: GameHudProps) {
  const miniCanvasRef = useRef<HTMLCanvasElement | null>(null);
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

    const camera = getCamera(st, window.innerWidth, window.innerHeight);
    const corner = unproject(camera, camera.x, camera.y);
    ctx.strokeStyle = '#fff2c4';
    ctx.lineWidth = 2;
    ctx.strokeRect(corner.x * sx, corner.y * sy, camera.width * sx / camera.scale, camera.height * sy / camera.scale);

    // Teammates share the blue field marker and never mask the player's gold dot.
    for (const ally of st.allies) {
      if (!ally.teammate || ally.hp <= 0) continue;
      ctx.fillStyle = '#67e8f9';
      ctx.strokeStyle = '#0c354e';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(ally.x * sx, ally.y * sy, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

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

  return (
    <div className="battle-map">
      <canvas data-guard-click ref={miniCanvasRef} width={400} height={300} onClick={handleMiniClick}
        title="点击沙盘小地图快速移动" className="w-full rounded-lg cursor-crosshair" />
      <p className="text-sm text-center"><span className="text-yellow-300">金色是你</span> · <span className="text-cyan-300">蓝色是队友</span> · 暂停查看战报</p>
      <div className="grid grid-cols-5 gap-1">
        {zones.map(zone => {
          const info = ZONE_WARPS[zone];
          const recall = zone === 'jiange' && hud.hero.recallCd > 0;
          return (
            <button key={zone} type="button" data-guard-click onClick={() => onWarp(zone)}
              aria-label={`传送至${info.name} [${info.key}]`}>
              <strong>{info.short}</strong>
              <span>{recall ? Math.ceil(hud.hero.recallCd) + 's' : info.key}</span>
            </button>
          );
        })}
      </div>
      <p>点地图行走，点地名传送。白框是当前视野。</p>
      <strong>剑阁战报 · 斩敌 {hud.kills} · 连斩 {hud.comboCount}</strong>
      <OpeningReport hud={hud} />
      <p>孔明 {hud.kongming.hp}/{hud.kongming.maxHp} · 盾 {hud.kongming.shield} · 甲 {hud.kongming.armor}</p>
      <p>{hud.quests.turtleEyeDone ? '✓ 黑市已开眼' : '杀白虎与玄武，找村长开眼'}</p>
      <p>{hud.quests.newCityOpened
        ? `✓ 孟达新城 Lv.${hud.quests.newCityLevel} 进贡中`
        : hud.quests.letter === 'carried' ? '已获密信，去新城交给孟达' : '第 8 波击败雅丹，交信给孟达'}</p>
      <p>{hud.hero.hasExclusive ? '✓ 已铸就英雄专属神器' : '打心魔镜像，铸 18 级专属神器'}</p>
      {hud.banners.map(b => <p key={b.id} className="text-amber-200">{b.title} · {b.subtitle}</p>)}
    </div>
  );
}

function BattleBag(props: GameHudProps) {
  const { hud, onSwapBags, onClickBagSlot, onMoveBagSlot, notices } = props;
  const { hero } = hud;
  const [moving, setMoving] = React.useState(false);
  const bag = hero.activeBag;
  return (
    <div className="battle-bag">
      <HeroVitals hero={hero} />
      <p>战斗时按 Tab 切包，背包内点切换。</p>
      <p>生命 {hero.hp}/{hero.maxHp} · 法力 {hero.mp}/{hero.maxMp} · 怒气 {Math.floor(hero.rage)}%</p>
      <p>攻击 {hero.atk} · 护甲 {hero.armor} · 经验 {hero.xp}/{hero.xpToNext}</p>
      <QuickItems {...props} />
      {Object.entries(notices).filter(([target]) => target.startsWith('item-')).map(([id, text]) => (
        <div key={id} role="status" className="text-amber-200">{text}</div>
      ))}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => { setMoving(false); onSwapBags(); }}>
          <ArrowLeftRight />{bag === 0 ? '主战包' : '战术包'} · 切换
        </button>
        <button type="button" aria-pressed={moving} onClick={() => setMoving(!moving)}>
          {moving ? '取消移包' : '移至另一包'}
        </button>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {hero.bags[bag].map((itemId, idx) => {
          const item = itemId ? ITEMS[itemId] : null;
          const cd = itemId ? hero.consumableCds[itemId] ?? 0 : 0;
          return (
            <button key={idx} type="button" disabled={!item} title={item?.description ?? '空装备格'}
              onClick={() => {
                if (moving) {
                  onMoveBagSlot(bag, idx);
                  setMoving(false);
                } else onClickBagSlot(bag, idx);
              }}
              onContextMenu={e => { e.preventDefault(); onMoveBagSlot(bag, idx); setMoving(false); }}>
              {item ? (
                <>
                  <span className="item-seal" style={{ backgroundColor: item.iconColor }}>{item.iconGlyph}</span>
                  {item.shortName || item.name}{cd > 0 && ' ' + Math.ceil(cd) + 's'}
                </>
              ) : idx + 1}
            </button>
          );
        })}
      </div>
      <p>点击用药，右键移包。普通词条仅当前包生效，快捷药和镜塔光环跨包，兽灵保留。</p>
      {HERO_DEFINITIONS[hero.id].skills.map((skill, idx) => (
        <p key={skill.key}><strong>{SKILL_KEYS[skill.key]} · {skill.name}</strong>　{skillDescription(hud.hero.id, hud.difficulty, idx)}</p>
      ))}
    </div>
  );
}

export function useBattleViewport(wave: number) {
  const [size, setSize] = React.useState(() => ({ width: window.innerWidth, height: window.innerHeight }));
  React.useLayoutEffect(() => {
    function resize() {
      setSize({ width: window.innerWidth, height: window.innerHeight });
    }
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  const view = getViewport(size.width, size.height, wave);
  return {
    'data-layout': view.layout,
    style: {
      '--wing': view.x + 'px',
      '--top': view.commandHeight + 'px',
      '--bottom': view.dockHeight + 'px',
      '--briefing': view.briefingHeight + 'px',
      '--reserve': RESERVE_HEIGHT + 'px',
    } as React.CSSProperties,
  };
}

export function GameHud(props: GameHudProps) {
  const { drawer, onDrawerChange } = props;
  const drawerTitle = drawer === 'map' ? '地图与任务' : '背包与道具';
  return (
    <div className="battle-hud" {...useBattleViewport(props.hud.wave)}>
      <div inert={!!drawer} onMouseDownCapture={e => {
        // Mouse presses and touch compatibility clicks must not cancel held controls.
        if (e.button !== 0 || !(e.target as Element).closest('button')) return;
        e.preventDefault();
        if (document.activeElement instanceof HTMLButtonElement) document.activeElement.blur();
      }}>
        <CommandBar {...props} />
        <TacticalBriefing {...props} />
        <CommandDock {...props} />
        <MandateReserve {...props} />
      </div>
      {drawer && (
        <div className="battle-scrim">
          <section className="battle-drawer battle-ink" data-drawer={drawer} role="dialog" aria-modal="true" aria-label={drawerTitle}>
            <div className="flex items-center justify-between">
              <h2 className="text-xl text-amber-200 font-display">{drawerTitle} · 已暂停</h2>
              <button type="button" autoFocus data-guard-click aria-label={'关闭' + drawerTitle} onClick={() => onDrawerChange(null)}>
                <X />
              </button>
            </div>
            {drawer === 'map' ? <BattleMap {...props} /> : <BattleBag {...props} />}
          </section>
        </div>
      )}
    </div>
  );
}
