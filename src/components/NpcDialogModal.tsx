import React, { useState } from 'react';
import { Eye, HelpCircle, ScrollText, ShieldCheck, Sparkles, X } from 'lucide-react';
import { QUIZ_QUESTIONS } from '../engine/data';
import { HudSnapshot, NpcEntity } from '../engine/types';

interface NpcDialogModalProps {
  npcId: NpcEntity['id'];
  hud: HudSnapshot;
  onAnswerQuiz: (qIdx: number, choiceIdx: number) => { ok: boolean; correct: boolean; message: string };
  onTriggerTurtleEye: () => { ok: boolean; message: string };
  onTurnInPelts: () => { ok: boolean; message: string };
  onDeliverMengda: () => { ok: boolean; message: string };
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
  onInteractGuanlu,
  onOpenForge,
  onClose,
}) => {
  const [reply, setReply] = useState<string | null>(null);
  const currentQuizIdx = hud.quests.quizAnswered % QUIZ_QUESTIONS.length;
  const currentQ = QUIZ_QUESTIONS[currentQuizIdx];

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4 pointer-events-auto">
      <div className="parchment-panel rounded-2xl w-full max-w-lg p-5">
        <div className="flex items-center justify-between pb-3 border-b border-[#B99A6B]">
          <h3 className="font-display text-2xl text-[#5D290D]">
            {npcId === 'village_chief' && '剑阁老村长 · 三国学堂与开眼'}
            {npcId === 'hunter' && '山林老猎户 · 兽皮收购'}
            {npcId === 'mengda' && '新城太守 · 孟达'}
            {npcId === 'guanlu' && '神算天师 · 管辂'}
            {npcId === 'blacksmith' && '神匠 · 蒲元'}
            {npcId === 'mirror_altar' && '上古英灵试炼碑'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭对话"
            className="w-8 h-8 rounded-lg bg-[#D7C199] border border-[#8B6232] flex items-center justify-center text-[#3D2210] hover:bg-[#C8AE82] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {reply && (
          <div className="mt-3 p-3 rounded-xl bg-[#3D2314] text-[#FDE68A] text-xs font-bold leading-relaxed">
            {reply}
          </div>
        )}

        <div className="mt-4 space-y-3">
          {npcId === 'village_chief' && (
            <>
              <div className="p-3 rounded-xl bg-[#EFE1C0] border border-[#B99A6B]">
                <div className="flex items-center justify-between text-xs font-black text-[#6B3710] mb-1.5">
                  <span className="flex items-center gap-1.5">
                    <HelpCircle className="w-4 h-4" />
                    三国智谋问答（{hud.quests.quizAnswered}/{hud.quests.quizMax}）
                  </span>
                  <span>答对 +1000金 / 答错强孔明</span>
                </div>
                {hud.quests.quizAnswered < hud.quests.quizMax ? (
                  <>
                    <p className="text-sm font-bold text-[#2E1A10] mb-2.5">{currentQ.q}</p>
                    <div className="space-y-1.5">
                      {currentQ.options.map((opt, idx) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => {
                            const res = onAnswerQuiz(currentQuizIdx, idx);
                            setReply(res.message);
                          }}
                          className="w-full text-left px-3 py-2 rounded-lg bg-[#FFF8E8] border border-[#9C7644] hover:bg-[#FFE8A3] text-xs font-bold text-[#2E1A10] cursor-pointer"
                        >
                          {String.fromCharCode(65 + idx)}. {opt}
                        </button>
                      ))}
                    </div>
                  </>
                ) : (
                  <p className="text-xs font-bold text-[#5C3A1B]">今日三题已全部考校完毕！</p>
                )}
              </div>

              <div className="p-3 rounded-xl bg-[#E6EFE4] border border-[#5D9468] flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-black text-[#14532D] flex items-center gap-1">
                    <Eye className="w-4 h-4" />
                    经典秘事：乌龟开眼
                  </div>
                  <p className="text-[11px] text-[#166534] mt-0.5">
                    击杀白虎与玄武后在此开眼，开启神秘黑市（售卖复活章、日月轮）！
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setReply(onTriggerTurtleEye().message)}
                  className="clash-btn-jade px-3.5 py-2 rounded-lg text-xs font-black cursor-pointer shrink-0 whitespace-nowrap"
                >
                  {hud.quests.turtleEyeDone ? '已开眼' : '玄武开眼'}
                </button>
              </div>
            </>
          )}

          {npcId === 'hunter' && (
            <div className="space-y-3">
              <p className="text-sm font-medium text-[#3D2210]">
                「西翼山林野猪、猛虎常年出没，少侠只管去打猎，每张【猛兽兽皮】老汉出价 350 金 + 3 木全收！」
              </p>
              <p className="text-xs font-bold text-[#6B3710]">
                累计已交兽皮：{hud.quests.peltsTurnedIn} 张
              </p>
              <button
                type="button"
                onClick={() => setReply(onTurnInPelts().message)}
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
                  ? `「新城当前 Lv.${hud.quests.newCityLevel}，每波自动为将军送上 ${1200 * hud.quests.newCityLevel} 金与 ${12 * hud.quests.newCityLevel} 木！继续扩建还能大幅强化孔明血甲！」`
                  : '「将军若能击败第 8 波西羌雅丹丞相并携其密信前来，孟达愿举新城来投，每波为剑阁源源不断输送金木！」'}
              </p>
              <button
                type="button"
                onClick={() => setReply(onDeliverMengda().message)}
                className="clash-btn-gold w-full py-2.5 rounded-xl text-sm font-black flex items-center justify-center gap-2 cursor-pointer"
              >
                <ScrollText className="w-4 h-4" />
                {hud.quests.newCityOpened
                  ? `扩建新城至 Lv.${Math.min(3, hud.quests.newCityLevel + 1)}`
                  : '呈交雅丹密信 · 开启新城'}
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
                onClick={() => setReply(onInteractGuanlu('four_beasts').message)}
                className="clash-btn-jade w-full py-2.5 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                四象共鸣赐福（穿3件圣兽装/四象戒 → 英雄全属性+40）
              </button>
              <button
                type="button"
                onClick={() => setReply(onInteractGuanlu('demon_god').message)}
                className="clash-btn-gold w-full py-2.5 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4" />
                魔神天命护阁（穿魔神战铠 → 孔明血甲暴涨 300% + 50%反伤）
              </button>
            </div>
          )}

          {npcId === 'blacksmith' && (
            <div className="space-y-3">
              <p className="text-sm font-medium text-[#3D2210]">
                「蒲元炉火正旺！青釭剑、四象圣灵戒、魔神战铠与各路名将 30 级专属皆可一键铸就！」
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenForge();
                }}
                className="clash-btn-gold w-full py-2.5 rounded-xl text-sm font-black cursor-pointer"
              >
                打开铁匠铸造蓝图
              </button>
            </div>
          )}

          {npcId === 'mirror_altar' && (
            <div className="space-y-2 text-xs font-medium text-[#3D2210] leading-relaxed">
              <p>东北上古墓穴镇压着三股惊天秘力，可直接向北/向东迎战：</p>
              <p>· <strong>心魔镜像（Lv.18+）</strong>：必爆【心魔天蚕丝】，锻造英雄专属武器！</p>
              <p>· <strong>项羽墓·蜚（Lv.28+）</strong>：守护上古神器【昆仑镜】（全图攻速+35%，减CD 25%）。</p>
              <p>· <strong>刑天墓·魃（Lv.30+）</strong>：守护上古神器【昊天塔】（全图敌军护甲-15，绝杀魔神核心）。</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
