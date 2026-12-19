import React, { useLayoutEffect, useRef } from 'react';
import { Award, Home, Play, RotateCcw, Trophy, X } from 'lucide-react';
import { DIFFICULTY_CONFIG, HERO_DEFINITIONS } from '../engine/data';
import { PersistentCodex, RunSummarySnapshot } from '../engine/types';
import { GAME_ASSETS } from '../game/assets';
import type { CodexSnapshot } from '../game/storage';

export const PauseModal: React.FC<{
  squad: React.ReactNode;
  onResume: () => void;
  onRestart: () => void;
  onTitle: () => void;
}> = ({ squad, onResume, onRestart, onTitle }) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
    <div className="wood-panel rounded-2xl w-full max-w-sm max-h-[92dvh] overflow-y-auto p-6 text-center">
      <h2 className="font-display text-4xl text-[#FFD452] text-stroke-sm">军务暂歇</h2>
      <p className="text-sm text-[#DFC8A2] mt-1 mb-5">战场时间已定格，可随时重返剑阁</p>
      {squad}
      <div className="flex flex-col gap-2.5">
        <button
          type="button"
          autoFocus
          data-guard-click
          onClick={onResume}
          className="clash-btn-jade py-3 rounded-xl text-base font-black flex items-center justify-center gap-2 cursor-pointer"
        >
          <Play className="w-5 h-5" />
          继续征战
        </button>
        <button
          type="button"
          data-guard-click
          onClick={onRestart}
          className="clash-btn-gold py-2.5 rounded-xl text-sm font-black flex items-center justify-center gap-2 cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
          重新开局
        </button>
        <button
          type="button"
          data-guard-click
          onClick={onTitle}
          className="py-2.5 rounded-xl bg-[#2A180F] border-2 border-[#7E572C] text-sm font-bold text-[#DFC8A2] hover:border-[#C89B54] flex items-center justify-center gap-2 cursor-pointer"
        >
          <Home className="w-4 h-4" />
          返回主界面
        </button>
      </div>
    </div>
  </div>
);

export function LeaveBattleModal({
  action,
  onCancel,
  onConfirm,
}: {
  action: 'restart' | 'title';
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const label = action === 'restart' ? '重新开局' : '返回主界面';

  useLayoutEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="leave-battle-title"
      aria-describedby="leave-battle-description"
      className="wood-panel fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl p-6 text-center backdrop:bg-black/70"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) event.preventDefault();
      }}
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
    >
      <h2 id="leave-battle-title" className="font-display text-2xl sm:text-3xl text-[#FFD452] text-stroke-sm">
        {label}？
      </h2>
      <p id="leave-battle-description" className="my-4 text-sm text-[#DFC8A2]">
        当前战局进度将丢失。
      </p>
      <div className="flex flex-col gap-2.5">
        <button
          type="button"
          autoFocus
          data-guard-click
          onClick={onCancel}
          className="clash-btn-jade py-3 rounded-xl text-base font-black cursor-pointer"
        >
          继续本局
        </button>
        <button
          type="button"
          data-guard-click
          onClick={onConfirm}
          className="py-2.5 rounded-xl bg-[#2A180F] border-2 border-[#7E572C] text-sm font-bold text-[#DFC8A2] hover:border-[#C89B54] cursor-pointer"
        >
          确认{label}
        </button>
      </div>
    </dialog>
  );
}

export function CodexSaveNotice({
  issue,
  onRetry,
}: {
  issue: NonNullable<CodexSnapshot['saveIssue']>;
  onRetry: () => void;
}) {
  return (
    <div className="my-3 flex items-center gap-3 rounded-lg border border-[#D98453] bg-[#411E14] p-2.5 text-left">
      <p role="alert" className="flex-1 text-sm font-bold text-[#FFE2B9]">
        {{
          pending: '进度保存失败。',
          corrupt: '存档格式异常，原档已保留。',
          conflict: '其他页面更新了存档，请重试合并。',
          unreadable: '暂时无法读取存档，已暂停写入。',
        }[issue]}刷新或关闭页面会丢失未保存的战绩与解锁。
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="clash-btn-gold shrink-0 rounded-lg px-3 py-1.5 text-sm font-black cursor-pointer"
      >
        重试保存
      </button>
    </div>
  );
}

export const GameOverModal: React.FC<{
  squad: React.ReactNode;
  summary: RunSummarySnapshot;
  bestScore: number;
  saveNotice: React.ReactNode;
  onPlayAgain: () => void;
  onTitle: () => void;
}> = ({ squad, summary, bestScore, saveNotice, onPlayAgain, onTitle }) => {
  const loss = summary.kongmingTopDamageSource;
  const attacker = loss?.source?.name;
  const advice = !attacker ? '下局留一枚天盾符，孔明遇险时按 3。'
    : attacker.includes('刺客') ? '刺客切后排时按 B 回城，留玄武保护孔明。'
    : attacker.includes('弓') ? '提前出城，点选弓手优先击杀。'
    : attacker.includes('骑') ? '冲锋前在孔明身前放玄武拦截。'
    : '留天盾符，敌人逼近孔明时按 3 开盾。';
  const isWin = summary.outcome === 'victory';
  const mins = Math.floor(summary.elapsedSeconds / 60);
  const secs = summary.elapsedSeconds % 60;
  const timeStr = `${mins}:${secs.toString().padStart(2, '0')}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="wood-panel rounded-2xl w-full max-w-md max-h-[92dvh] overflow-y-auto p-6 text-center">
        <div className="flex justify-center mb-2">
          <img
            src={GAME_ASSETS.emblemCrest}
            alt="剑阁战绩徽章"
            referrerPolicy="no-referrer"
            className="w-16 h-16 rounded-full border-3 border-[#F5B027] object-cover"
          />
        </div>
        <h2
          className={`font-display text-[clamp(22px,7vw,36px)] text-stroke-sm ${
            isWin ? 'text-[#FFD452]' : 'text-[#F87171]'
          }`}
        >
          {isWin ? '横扫八荒 · 剑阁凯旋！' : '剑阁失守 · 孔明陨落'}
        </h2>
        <p className="text-sm text-[#DFC8A2] mt-1">
          {summary.heroName} · {DIFFICULTY_CONFIG[summary.difficulty].name} · 用时 {timeStr}
        </p>

        {squad}
        {/* 3 crisp tabular-nums mastery/progress tiles */}
        <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5 my-5">
          <div className="bg-[#29170E] border border-[#7E572C] rounded-xl px-1 py-3 sm:p-3">
            <div className="text-sm text-[#C8B28E]">抵达波次</div>
            <div className="font-cartoon-num text-lg sm:text-2xl break-all text-[#FFD452] tabular-nums mt-0.5">
              {summary.waveReached}/{summary.totalWaves}
            </div>
          </div>
          <div className="bg-[#29170E] border border-[#7E572C] rounded-xl px-1 py-3 sm:p-3">
            <div className="text-sm text-[#C8B28E]">全队 / 首领</div>
            <div className="font-cartoon-num text-lg sm:text-2xl break-all text-[#4ADE80] tabular-nums mt-0.5">
              {summary.kills} / {summary.bossesSlain}
            </div>
          </div>
          <div className="bg-[#29170E] border border-[#7E572C] rounded-xl px-1 py-3 sm:p-3">
            <div className="text-sm text-[#C8B28E]">战功总评</div>
            <div className="font-cartoon-num text-lg sm:text-2xl break-all text-[#38BDF8] tabular-nums mt-0.5">
              {summary.score.toLocaleString()}
            </div>
          </div>
        </div>

        <p className="text-sm text-[#E5D3B3] mb-5 tabular-nums">
          历史最高战功：{Math.max(bestScore, summary.score).toLocaleString()} · 铸造次数 {summary.artifactsForged} · 降服灵兽 {summary.beastsTamed} 只
        </p>

        {!isWin && (
          <div className="mb-4 text-sm text-amber-100">
            孔明倒下前 10 秒 · {attacker ?? '来源不明'}
            {loss && <span> 扣血 {loss.hpDamage} · 破盾 {loss.shieldDamage}</span>}
            <p className="font-bold text-amber-300">{advice}</p>
          </div>
        )}
        {saveNotice}
        <div className="flex gap-3">
          <button
            type="button"
            data-guard-click
            onClick={onTitle}
            className="flex-1 py-3 rounded-xl bg-[#2A180F] border-2 border-[#7E572C] text-sm font-bold text-[#DFC8A2] hover:border-[#C89B54] cursor-pointer whitespace-nowrap"
          >
            返回主界面
          </button>
          <button
            type="button"
            data-start="true"
            data-guard-click
            onClick={onPlayAgain}
            className="flex-1 clash-btn-gold py-3 rounded-xl text-base font-black flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4" />
            {isWin ? '再战新局' : '卷土重来'}
          </button>
        </div>
      </div>
    </div>
  );
};

export const CodexModal: React.FC<{
  codex: PersistentCodex;
  saveNotice: React.ReactNode;
  onClose: () => void;
}> = ({ codex, saveNotice, onClose }) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
    <div className="wood-panel rounded-2xl w-full max-w-xl max-h-[92dvh] overflow-y-auto p-5">
      <div className="flex items-center justify-between pb-3 border-b border-[#8B6232]/60">
        <div className="flex items-center gap-2">
          <Trophy className="w-6 h-6 text-[#FFD452]" />
          <h2 className="font-display text-2xl sm:text-3xl text-[#FFD452] text-stroke-sm">八荒图鉴与战绩碑</h2>
        </div>
        <button
          type="button"
          data-guard-click
          onClick={onClose}
          aria-label="关闭图鉴"
          className="w-9 h-9 rounded-lg bg-[#2A180F] border border-[#8B6232] flex items-center justify-center text-[#F8EED8] cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {saveNotice}
      <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5 my-4 text-center">
        <div className="bg-[#29170E] border border-[#7E572C] rounded-xl px-1 py-3 sm:p-3">
          <div className="text-sm text-[#C8B28E]">最高波次</div>
          <div className="font-cartoon-num text-lg sm:text-2xl break-all text-[#FFD452] tabular-nums">{codex.bestWave}/18</div>
        </div>
        <div className="bg-[#29170E] border border-[#7E572C] rounded-xl px-1 py-3 sm:p-3">
          <div className="text-sm text-[#C8B28E]">凯旋次数</div>
          <div className="font-cartoon-num text-lg sm:text-2xl break-all text-[#4ADE80] tabular-nums">{codex.victories}</div>
        </div>
        <div className="bg-[#29170E] border border-[#7E572C] rounded-xl px-1 py-3 sm:p-3">
          <div className="text-sm text-[#C8B28E]">最高战功</div>
          <div className="font-cartoon-num text-lg sm:text-2xl break-all text-[#38BDF8] tabular-nums">
            {codex.bestScore.toLocaleString()}
          </div>
        </div>
      </div>

      <div className="bg-[#29170E] border border-[#7E572C] rounded-xl p-3.5 space-y-2.5 text-sm">
        <div className="font-black text-[#FFD452] flex items-center gap-1.5">
          <Award className="w-4 h-4" />
          已解锁蜀汉名将（{codex.unlockedHeroes.length}/5）
        </div>
        <div className="flex flex-wrap gap-2">
          {(['guanping', 'zhaotong', 'jiangwei', 'fazheng', 'zhaoyun'] as const).map((id) => {
            const ok = codex.unlockedHeroes.includes(id);
            return (
              <span
                key={id}
                className={`px-2.5 py-1 rounded-md font-bold ${
                  ok
                    ? 'bg-[#1D4E3B] text-[#A7F3D0] border border-[#34D399]'
                    : 'bg-[#21140E] text-[#7D664D] border border-[#4D341D]'
                }`}
              >
                {ok ? HERO_DEFINITIONS[id].name : '未解锁隐藏名将'}
              </span>
            );
          })}
        </div>
        <p className="text-[#C8B28E] pt-1">
          提示：在点将台虎符密令输入 <strong className="text-[#FDE047]">长坂英雄尚在</strong> 可提前觉醒赵子龙，输入 <strong className="text-[#FDE047]">fazheng</strong> 解锁法正，输入 <strong className="text-[#FDE047]">beidiwang</strong> 领军饷！
        </p>
      </div>
    </div>
  </div>
);
