import { useBattleViewport } from './GameHud';
import { currentVillageQuestion } from '../engine/simulation';
import React, { useState } from 'react';
import { ScrollText, ShieldCheck, Sparkles, X } from 'lucide-react';
import { QUIZ_QUESTIONS } from '../engine/data';
import { HudSnapshot, NpcEntity } from '../engine/types';

interface NpcDialogModalProps {
  npcId: NpcEntity['id'];
  hud: HudSnapshot;
  onAnswerQuiz: (qIdx: number, choiceIdx: number) => { ok: boolean; correct: boolean; message: string };
  onTriggerTurtleEye: () => { ok: boolean; message: string };
  onTurnInPelts: () => { ok: boolean; message: string };
  onDeliverMengda: () => { ok: boolean; message: string };
  onUpgradeMengda: () => { ok: boolean; message: string };
  onInteractGuanlu: (action: 'four_beasts' | 'demon_god') => { ok: boolean; message: string };
  onOpenForge: () => void;
  onClose: () => void;
}

export const NpcDialogModal: React.FC<NpcDialogModalProps> = ({
  npcId,
  hud,
  onAnswerQuiz,
  onTriggerTurtleEye,
  onTurnInPelts,
  onDeliverMengda,
  onUpgradeMengda,
  onInteractGuanlu,
  onOpenForge,
  onClose,
}) => {
  const [reply, setReply] = useState<string | null>(null);
  const completed = React.useRef(new Set<string>());
  function submit(action: string, invoke: () => { ok: boolean; message: string }) {
    if (completed.current.has(action)) return;
    const result = invoke();
    if (result.ok) completed.current.add(action);
    setReply(result.message);
  }
  const currentQuizIdx = currentVillageQuestion(hud);
  const currentQ = currentQuizIdx === null ? null : QUIZ_QUESTIONS[currentQuizIdx];

  const battleViewport = useBattleViewport(hud.wave);
  if (npcId === 'village_chief') {
    return (
      <div className="village-session" {...battleViewport}>
        {(hud.assassinAlert || hud.kongming.hurtAlert) && (
          <div role="status" className="village-warning">
            <strong>第 {hud.wave} 波　孔明 {hud.kongming.hp}/{hud.kongming.maxHp}</strong>
            <div>
              {hud.kongming.hurtAlert && '孔明遇袭　'}
              {hud.assassinAlert && '刺客偷袭　'}
              按 B 回城
            </div>
          </div>
        )}
        <section role="dialog" aria-label="人物对话" className="village-panel">
          <div className="village-tools">
            <div>
              <strong>剑阁村长</strong>
              <div>答题时战斗继续</div>
            </div>
            <button type="button" data-guard-click onClick={onClose} aria-label="关闭对话">
              <X size={19} />
            </button>
          </div>
          <div className="village-quiz">
            <div className="village-reward">
              <strong>三国智谋问答（{hud.quests.quizAnswered}/{hud.quests.quizMax}）</strong>
              <span>答对 +400 金</span>
            </div>
            {reply && <p className="font-bold text-[#823415]">{reply}</p>}
            {currentQ && currentQuizIdx !== null ? (
              <>
                <p>{currentQ.q}</p>
                <div className="village-answers">
                  {currentQ.options.map((opt, idx) => (
                    <button key={opt} type="button" onClick={() => submit('quiz', () => onAnswerQuiz(currentQuizIdx, idx))}>
                      {String.fromCharCode(65 + idx)}. {opt}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <p>{hud.wave < 7 ? `本段已答，第 ${hud.wave <= 3 ? 4 : 7} 波可再来。` : '本局问答已结束。'}</p>
            )}
          </div>
          <div className="village-eye">
            <span>击杀白虎与玄武，再找村长开眼，解锁神秘黑市。</span>
            <button type="button" className="clash-btn-jade" onClick={() => submit('eye', onTriggerTurtleEye)}>
              {hud.quests.turtleEyeDone ? '已开眼' : '玄武开眼'}
            </button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-40 flex flex-col items-center justify-center gap-2 bg-black/60 p-3 pointer-events-auto">
      {(hud.assassinAlert || hud.kongming.hurtAlert || hud.banners.length > 0) && (
        <div role="status" className="shrink-0 max-w-lg rounded-lg border border-amber-400 bg-[#561F13] px-3 py-1 text-center text-sm font-bold text-amber-100">
          {hud.kongming.hurtAlert && '孔明遇袭 · '}
          {hud.assassinAlert && '刺客偷袭 · 按 B 回城 '}
          {hud.banners.at(-1)?.title}
        </div>
      )}
      <div role="dialog" aria-label="人物对话" className="parchment-panel min-h-0 rounded-2xl w-full max-w-lg max-h-[90dvh] overflow-y-auto p-5">
        <div className="flex items-center justify-between pb-3 border-b border-[#B99A6B]">
          <h3 className="font-display text-2xl text-[#5D290D]">
            {npcId === 'hunter' && '山林老猎户 · 兽皮收购'}
            {npcId === 'mengda' && '新城太守 · 孟达'}
            {npcId === 'guanlu' && '神算天师 · 管辂'}
            {npcId === 'blacksmith' && '神匠 · 蒲元'}
            {npcId === 'mirror_altar' && '上古英灵试炼碑'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            data-guard-click
            aria-label="关闭对话"
            className="w-8 h-8 rounded-lg bg-[#D7C199] border border-[#8B6232] flex items-center justify-center text-[#3D2210] hover:bg-[#C8AE82] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {reply && (
          <div className="mt-3 p-3 rounded-xl bg-[#3D2314] text-[#FDE68A] text-sm font-bold leading-relaxed">
            {reply}
          </div>
        )}

        <p className="mt-2 text-sm text-[#6B3710]">战斗已暂停，关闭对话后继续。</p>
        <div className="mt-4 space-y-3">
          {npcId === 'hunter' && (
            <div className="space-y-3">
              <p className="text-sm font-medium text-[#3D2210]">
                「西翼山林野猪、猛虎常年出没，少侠只管去打猎，每张【猛兽兽皮】老汉出价 350 金 + 3 木全收！」
              </p>
              <p className="text-sm font-bold text-[#6B3710]">
                累计已交兽皮：{hud.quests.peltsTurnedIn} 张
              </p>
              <button
                type="button"
                onClick={() => submit('pelts', onTurnInPelts)}
                className="clash-btn-gold w-full py-2.5 rounded-xl text-sm font-black cursor-pointer"
              >
                交付背包中全部猛兽兽皮
              </button>
            </div>
          )}

          {npcId === 'mengda' && (
            <div className="space-y-3">
              <p className="text-sm font-medium text-[#3D2210]">
                {hud.quests.newCityOpened
                  ? `「新城当前 Lv.${hud.quests.newCityLevel}，每实际守住一波送上 ${1200 * hud.quests.newCityLevel} 金与 ${12 * hud.quests.newCityLevel} 木！继续扩建还能大幅强化孔明血甲！」`
                  : '「将军若能击败第 8 波西羌雅丹丞相并携其密信前来，孟达愿举新城来投，每波为剑阁源源不断输送金木！」'}
              </p>
              <button
                type="button"
                disabled={hud.quests.newCityLevel >= 3}
                onClick={() => submit('city', hud.quests.newCityOpened ? onUpgradeMengda : onDeliverMengda)}
                className="clash-btn-gold w-full py-2.5 rounded-xl text-sm font-black flex items-center justify-center gap-2 cursor-pointer"
              >
                <ScrollText className="w-4 h-4" />
                {hud.quests.newCityLevel >= 3 ? '新城已满级' : hud.quests.newCityOpened
                  ? `扩建新城至 Lv.${Math.min(3, hud.quests.newCityLevel + 1)}（${1800 * hud.quests.newCityLevel}金 + ${16 * hud.quests.newCityLevel}木）`
                  : '呈交密信 · +1500 金和 15 木，孔明生命与上限 +3500、甲 +6'}
              </button>
            </div>
          )}

          {npcId === 'guanlu' && (
            <div className="space-y-2.5">
              <p className="text-sm font-medium text-[#3D2210]">
                「贫道夜观天象，剑阁气运系于四象与魔神战铠。集齐神装前来，贫道必逆天改命！」
              </p>
              <button
                type="button"
                onClick={() => submit('beasts', () => onInteractGuanlu('four_beasts'))}
                className="clash-btn-jade w-full py-2.5 rounded-xl text-sm font-black flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                四象共鸣赐福（穿3件圣兽装/四象戒 → 英雄全属性+40）
              </button>
              <button
                type="button"
                onClick={() => submit('demon', () => onInteractGuanlu('demon_god'))}
                className="clash-btn-gold w-full py-2.5 rounded-xl text-sm font-black flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4" />
                {hud.kongming.guanluBlessed ? '已获魔神天命护阁' : `穿魔神战铠 → 孔明生命上限×2.5 至 ${Math.round(hud.kongming.maxHp * 2.5)} 并回满、护甲+25、普攻+280、反伤50%`}
              </button>
            </div>
          )}

          {npcId === 'blacksmith' && (
            <div className="space-y-3">
              <p className="text-sm font-medium text-[#3D2210]">
                「蒲元炉火正旺！青釭剑、四象圣灵戒、魔神战铠与各路名将 18 级专属皆可一键铸就！」
              </p>
              <button
                type="button"
                onClick={() => {
                  onOpenForge();
                }}
                className="clash-btn-gold w-full py-2.5 rounded-xl text-sm font-black cursor-pointer"
              >
                打开铁匠铸造蓝图
              </button>
            </div>
          )}

          {npcId === 'mirror_altar' && (
            <div className="space-y-2 text-sm font-medium text-[#3D2210] leading-relaxed">
              <p>东北上古墓穴镇压着三股惊天秘力，可直接向北/向东迎战：</p>
              <p>· <strong>心魔镜像（Lv.18+）</strong>：必爆【心魔天蚕丝】，锻造英雄专属武器！</p>
              <p>· <strong>项羽墓·蜚（Lv.28+）</strong>：守护上古神器【昆仑镜】（两包光环攻速+35%、减冷25%，当前包再减冷25%，减冷上限55%）。</p>
              <p>· <strong>刑天墓·魃（Lv.30+）</strong>：守护上古神器【昊天塔】（两包光环使敌军护甲-15）。</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
