import React, { useState } from 'react';
import { Flame, Hammer, Lock, Shield, ShoppingBag, Sparkles, X } from 'lucide-react';
import { ITEMS, MANDATE_CARDS, RECIPES, SHOP_ITEM_IDS } from '../engine/data';
import { mandatePreview } from '../engine/mandates';
import { fortifyLimit } from '../engine/protection';
import { HudSnapshot } from '../engine/types';

interface ForgeDrawerProps {
  hud: HudSnapshot;
  onBuyItem: (itemId: string) => string | null;
  onForgeRecipe: (recipeId: string) => string | null;
  onBuyTome: (attr: 'str' | 'agi' | 'int', count?: 1 | 5, requestId?: string) => string | null;
  onUpgradeTower: (towerId: string) => string | null;
  onFortifyKongming: () => string | null;
  onUpgradeMandate: () => string | null;
  onClose: () => void;
}

let nextTomeRequest = 0;

export const ForgeDrawer: React.FC<ForgeDrawerProps> = ({
  hud,
  onBuyItem,
  onForgeRecipe,
  onBuyTome,
  onUpgradeTower,
  onFortifyKongming,
  onUpgradeMandate,
  onClose,
}) => {
  const tomeEventIds = React.useRef(new WeakMap<Event, string>());
  const buyFive = (event: React.MouseEvent, attr: 'str' | 'agi' | 'int', label: string) => {
    let requestId = tomeEventIds.current.get(event.nativeEvent);
    if (!requestId) { requestId = `tome-${++nextTomeRequest}`; tomeEventIds.current.set(event.nativeEvent, requestId); }
    handleAction(() => onBuyTome(attr, 5, requestId), `${label} +60！`);
  };
  const [tab, setTab] = useState<'forge' | 'shop' | 'defense'>('forge');
  const [feedback, setFeedback] = useState<string | null>(null);

  const ownedCount = (id: string) => {
    let c = 0;
    for (const bag of hud.hero.bags) {
      for (const s of bag) if (s === id) c++;
    }
    return c;
  };

  const handleAction = (fn: () => string | null, okMsg: string) => {
    const err = fn();
    setFeedback(err ? `提示：${err}` : okMsg);
  };

  const visibleRecipes = RECIPES.filter(
    (r) => !r.heroExclusive || r.heroExclusive === hud.hero.id,
  );
  const cap = fortifyLimit(hud.difficulty, hud.hero.id);
  const atFortifyCap = hud.kongming.fortifyLevel >= cap;
  const nextFortify = hud.kongming.fortifyLevel + 1;
  const fortifyHealing = Math.min(3800, hud.kongming.maxHp + 3200 - hud.kongming.hp);
  const upgradeWood = 12 * hud.mandateLevel;
  const atMandateCap = hud.mandateLevel >= 5;

  return (
    <div className="fixed inset-y-0 right-0 z-40 w-full max-w-[440px] p-1.5 sm:p-3 pointer-events-auto flex flex-col">
      <div className="wood-panel rounded-2xl flex-1 flex flex-col overflow-hidden">
        {/* Top Bar */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#8B6232]/60 bg-[#2C1810]">
          <div>
            <h2 className="font-display text-2xl text-[#FFD452] text-stroke-sm">
              蒲元铁匠铺 · 神兵军需
            </h2>
            <div className="flex flex-wrap items-center gap-x-3 text-sm font-bold mt-0.5 tabular-nums">
              <span className="text-[#FDE047]">金币 {hud.gold}</span>
              <span className="text-[#6EE7B7]">木材 {hud.wood}</span>
              <span className="text-[#DFC8A2]">
                黑市：{hud.quests.turtleEyeDone ? '已开眼营业' : '需乌龟开眼'}
              </span>
            </div>
          </div>
          <button
            type="button"
            data-guard-click
            onClick={onClose}
            aria-label="关闭铁匠铺"
            className="w-9 h-9 rounded-lg bg-[#3C2216] border-2 border-[#8B6232] flex items-center justify-center text-[#F8EED8] hover:border-[#FFD452] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Segmented Tabs */}
        <div className="grid grid-cols-3 gap-1 p-1.5 sm:p-2.5 bg-[#26140D]">
          <button
            type="button"
            onClick={() => setTab('forge')}
            className={`py-2 rounded-lg text-sm font-black flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
              tab === 'forge'
                ? 'bg-[#C8821A] text-[#281305] border border-[#FFE082]'
                : 'bg-[#3A2216] text-[#DFC8A2] hover:text-white'
            }`}
          >
            <Hammer className="w-3.5 h-3.5" />
            神器铸造
          </button>
          <button
            type="button"
            onClick={() => setTab('shop')}
            className={`py-2 rounded-lg text-sm font-black flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
              tab === 'shop'
                ? 'bg-[#C8821A] text-[#281305] border border-[#FFE082]'
                : 'bg-[#3A2216] text-[#DFC8A2] hover:text-white'
            }`}
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            装备与黑市
          </button>
          <button
            type="button"
            onClick={() => setTab('defense')}
            className={`py-2 rounded-lg text-sm font-black flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
              tab === 'defense'
                ? 'bg-[#C8821A] text-[#281305] border border-[#FFE082]'
                : 'bg-[#3A2216] text-[#DFC8A2] hover:text-white'
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            城防与兵书
          </button>
        </div>

        {feedback && (
          <div className="mx-3 mt-2 px-3 py-1.5 rounded-lg bg-[#20120B] border border-[#C89B54] text-sm font-bold text-[#FDE047]">
            {feedback}
          </div>
        )}

        {/* Tab Body */}
        <div key={tab} className="flex-1 overflow-y-auto overscroll-contain p-2 sm:p-3 space-y-2.5">
          {tab === 'forge' &&
            visibleRecipes.map((rec) => {
              const resItem = ITEMS[rec.resultItemId];
              const countsNeeded = new Map<string, number>();
              for (const ing of rec.ingredients) {
                countsNeeded.set(ing, (countsNeeded.get(ing) ?? 0) + 1);
              }
              let allIngsReady = true;
              for (const [ing, need] of countsNeeded.entries()) {
                if (ownedCount(ing) < need) allIngsReady = false;
              }
              const levelOk = !rec.minLevel || hud.hero.level >= rec.minLevel;
              const canForge =
                allIngsReady && levelOk && hud.gold >= rec.goldCost && hud.wood >= rec.woodCost;

              return (
                <div
                  key={rec.id}
                  className={`rounded-xl p-3 border-2 ${
                    canForge
                      ? 'bg-[#2C3A23] border-[#34D399]'
                      : 'bg-[#2B1910] border-[#6A4826]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div
                        className="w-10 h-10 rounded-lg border-2 border-[#2A160C] flex items-center justify-center font-black text-base text-[#1E120B] shrink-0"
                        style={{ backgroundColor: resItem.iconColor }}
                      >
                        {resItem.iconGlyph}
                      </div>
                      <div>
                        <div className="text-sm font-black text-[#FFF3D6] flex items-center gap-1.5">
                          {resItem.name}
                          {rec.heroExclusive && (
                            <span className="text-sm text-[#38BDF8]">专属</span>
                          )}
                        </div>
                        <p className="text-sm text-[#D8C2A0] leading-snug">
                          {resItem.description}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Ingredients Checklist */}
                  <div className="flex flex-wrap items-center gap-2 mt-2 text-sm font-bold">
                    {Array.from(countsNeeded.entries()).map(([ingId, qty]) => {
                      const have = ownedCount(ingId);
                      const ok = have >= qty;
                      return (
                        <span
                          key={ingId}
                          className={ok ? 'text-[#4ADE80]' : 'text-[#FCA5A5]'}
                        >
                          {ITEMS[ingId]?.shortName ?? ingId} {Math.min(have, qty)}/{qty}
                        </span>
                      );
                    })}
                    {rec.minLevel && (
                      <span className={levelOk ? 'text-[#4ADE80]' : 'text-[#FDE047]'}>
                        · 需 Lv.{rec.minLevel}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between mt-2.5 pt-2 border-t border-[#5A3B1E]">
                    <span className="text-sm font-bold tabular-nums text-[#EBD6B2]">
                      {rec.goldCost} 金 · {rec.woodCost} 木
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        handleAction(() => onForgeRecipe(rec.id), `铸造成功：${resItem.name}！`)
                      }
                      className={`px-3.5 py-1.5 rounded-lg text-sm font-black cursor-pointer whitespace-nowrap ${
                        canForge ? 'clash-btn-jade' : 'bg-[#422A1C] text-[#A89172] border border-[#6E4B28]'
                      }`}
                    >
                      立即铸造
                    </button>
                  </div>
                </div>
              );
            })}

          {tab === 'shop' && (
            <p className="text-sm text-amber-100">装备词条仅当前包生效。昆仑镜与昊天塔光环跨包，已获兽灵保留。快捷药按 1 / 2 / 3 可直接使用两包物品。</p>
          )}
          {tab === 'shop' &&
            SHOP_ITEM_IDS.map((id) => {
              const item = ITEMS[id];
              const locked = !!item.requiresBlackMarket && !hud.quests.turtleEyeDone;
              const gCost = item.goldCost ?? 0;
              const wCost = item.woodCost ?? 0;
              const canAfford = hud.gold >= gCost && hud.wood >= wCost && !locked;

              return (
                <div
                  key={id}
                  className={`rounded-xl p-2.5 border flex items-center justify-between gap-2.5 ${
                    locked
                      ? 'bg-[#21140E] border-[#4B311B] opacity-75'
                      : 'bg-[#2B1910] border-[#6E4B28]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className="w-9 h-9 rounded-lg border-2 border-[#2A160C] flex items-center justify-center font-black text-sm text-[#1E120B] shrink-0"
                      style={{ backgroundColor: item.iconColor }}
                    >
                      {locked ? <Lock className="w-4 h-4" /> : item.iconGlyph}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-black text-[#FFF3D6]">
                        {item.name}
                        {item.requiresBlackMarket && (
                          <span className="ml-1.5 text-sm text-[#C084FC]">黑市奇宝</span>
                        )}
                      </div>
                      <p className="text-sm text-[#CFB894]">{item.description}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={locked}
                    onClick={() =>
                      handleAction(() => onBuyItem(id), `已购入 ${item.name}`)
                    }
                    className={`px-3 py-1.5 rounded-lg text-sm font-black shrink-0 tabular-nums cursor-pointer whitespace-nowrap ${
                      locked
                        ? 'bg-[#311E15] text-[#8E7358] cursor-not-allowed'
                        : canAfford
                          ? 'clash-btn-gold'
                          : 'bg-[#3E261A] text-[#B89D7A] border border-[#6E4B28]'
                    }`}
                  >
                    {locked ? '未开眼' : `${gCost}金${wCost > 0 ? ` ${wCost}木` : ''}`}
                  </button>
                </div>
              );
            })}

          {tab === 'defense' && (
            <div className="space-y-3">
              {/* Kongming Fortification */}
              <div className="rounded-xl p-3 bg-[#1F342A] border-2 border-[#34D399]">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-black text-[#A7F3D0]">
                    加固诸葛亮八卦坛（Lv.{hud.kongming.fortifyLevel}）
                  </span>
                  <span className="text-sm font-bold text-[#FDE047] tabular-nums">
                    {atFortifyCap ? '已达上限' : `${600 * nextFortify}金 · ${10 * nextFortify}木`}
                  </span>
                </div>
                <p className="text-sm text-[#D1FAE5] mt-1">
                  {Number.isFinite(cap) && `本局上限${cap}级。 `}
                  {!atFortifyCap && `上限+3200、回血${fortifyHealing}、护甲+5、护盾+1400、`}
                  {hud.kongming.guanluBlessed ? '反伤维持50%' : '每级反伤加5个百分点，上限45%'}
                </p>
                <button
                  type="button"
                  disabled={atFortifyCap}
                  onClick={() => handleAction(onFortifyKongming, '剑阁八卦坛已加固！')}
                  className="clash-btn-jade w-full mt-2 py-2 rounded-lg text-sm font-black cursor-pointer disabled:opacity-50"
                >
                  强化孔明本体防线
                </button>
              </div>

              {/* Mandate Card Upgrade */}
              <div className="rounded-xl p-3 bg-[#2E2012] border-2 border-[#F59E0B]">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-black text-[#FDE68A] flex items-center gap-1.5">
                    <Flame className="w-4 h-4 text-[#F59E0B]" />
                    皇家军令升阶（Lv.{hud.mandateLevel}/5）
                  </span>
                  <span className="text-sm font-bold text-[#6EE7B7] tabular-nums">
                    {atMandateCap ? '满级' : `${upgradeWood} 木`}
                  </span>
                </div>
                <dl className="space-y-1.5 text-sm text-[#EBD6B2] mt-2" aria-label={atMandateCap ? '满级军令效果' : '本级与下级军令效果'}>
                  {Object.values(MANDATE_CARDS).map(card => (
                    <div key={card.id} className="rounded-md bg-black/20 px-2 py-1.5">
                      <dt className="font-black text-[#FDE68A]">{card.name}</dt>
                      <dd>{mandatePreview(card.id, hud.mandateLevel, hud.wave, hud.hero.atk)}</dd>
                    </div>
                  ))}
                </dl>
                <button
                  type="button"
                  disabled={atMandateCap}
                  onClick={() => handleAction(onUpgradeMandate, '军令已升阶')}
                  className="clash-btn-gold w-full mt-2 py-2 rounded-lg text-sm font-black cursor-pointer disabled:opacity-50"
                >
                  {atMandateCap ? '已达最高阶' : '木材升阶军令'}
                </button>
              </div>

              {/* 4 Towers */}
              <div className="bg-[#2B1910] border border-[#6E4B28] rounded-xl p-3 space-y-2">
                <div className="text-sm font-black text-[#FFD452]">剑阁四方守城箭塔</div>
                {hud.towers.map((t) => (
                  <div key={t.id} className="flex items-center justify-between gap-2 text-sm">
                    <div>
                      <span className="font-bold text-[#FFF3D6]">{t.name}</span>
                      <span className="ml-2 text-[#BFA582] tabular-nums">
                        Lv.{t.level}/{t.maxLevel} · {t.hp}/{t.maxHp}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={t.level >= t.maxLevel}
                      onClick={() => handleAction(() => onUpgradeTower(t.id), `${t.name} 升级成功！`)}
                      className="clash-btn-gold px-2.5 py-1 rounded-md text-sm font-black cursor-pointer disabled:opacity-45 whitespace-nowrap"
                    >
                      {t.level >= t.maxLevel ? '满级' : `${450 * t.level}金 ${4 * t.level}木`}
                    </button>
                  </div>
                ))}
              </div>

              {/* Infinite Attribute Tomes */}
              <div className="bg-[#2B1910] border border-[#6E4B28] rounded-xl p-3">
                <div className="flex items-center gap-1.5 text-sm font-black text-[#FFD452] mb-2">
                  <Sparkles className="w-4 h-4" />
                  无限研读属性兵书（950 金 / 本）
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => handleAction(() => onBuyTome('str'), '力量 +12！')}
                    className="clash-btn-crimson py-2 rounded-lg text-sm font-black cursor-pointer"
                  >
                    力量 +12
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAction(() => onBuyTome('agi'), '敏捷 +12！')}
                    className="clash-btn-jade py-2 rounded-lg text-sm font-black cursor-pointer"
                  >
                    敏捷 +12
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAction(() => onBuyTome('int'), '智力 +12！')}
                    className="clash-btn-gold py-2 rounded-lg text-sm font-black cursor-pointer"
                  >
                    智力 +12
                  </button>
                </div>
                <p className="mt-3 mb-2 text-sm font-bold text-[#DFC8A2]">一次 5 本：4750 金，单项属性 +60</p>
                <div className="grid grid-cols-3 gap-2">
                  <button type="button" onClick={(event) => buyFive(event, 'str', '力量')} className="clash-btn-crimson py-2 rounded-lg text-sm font-black cursor-pointer">力量 +60</button>
                  <button type="button" onClick={(event) => buyFive(event, 'agi', '敏捷')} className="clash-btn-jade py-2 rounded-lg text-sm font-black cursor-pointer">敏捷 +60</button>
                  <button type="button" onClick={(event) => buyFive(event, 'int', '智力')} className="clash-btn-gold py-2 rounded-lg text-sm font-black cursor-pointer">智力 +60</button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
