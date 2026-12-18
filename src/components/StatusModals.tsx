import React from 'react';
import { Award, Home, Play, RotateCcw, Trophy, X } from 'lucide-react';
import { DIFFICULTY_CONFIG, HERO_DEFINITIONS } from '../engine/data';
import { PersistentCodex, RunSummarySnapshot } from '../engine/types';
import { GAME_ASSETS } from '../game/assets';

export const PauseModal: React.FC<{
  onResume: () => void;
  onRestart: () => void;
  onTitle: () => void;
}> = ({ onResume, onRestart, onTitle }) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
    <div className="wood-panel rounded-2xl w-full max-w-sm p-6 text-center">
      <h2 className="font-display text-4xl text-[#FFD452] text-stroke-sm">军务暂歇</h2>
      <p className="text-xs text-[#DFC8A2] mt-1 mb-5">战场时间已定格，可随时重返剑阁</p>
      <div className="flex flex-col gap-2.5">
        <button
          type="button"
          onClick={onResume}
          className="clash-btn-jade py-3 rounded-xl text-base font-black flex items-center justify-center gap-2 cursor-pointer"
        >
          <Play className="w-5 h-5" />
          继续征战
        </button>
        <button
          type="button"
          onClick={onRestart}
          className="clash-btn-gold py-2.5 rounded-xl text-sm font-black flex items-center justify-center gap-2 cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
          重新开局
        </button>
        <button
          type="button"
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

export const GameOverModal: React.FC<{
  summary: RunSummarySnapshot;
  bestScore: number;
  onPlayAgain: () => void;
  onTitle: () => void;
}> = ({ summary, bestScore, onPlayAgain, onTitle }) => {
  const isWin = summary.outcome === 'victory';
  const mins = Math.floor(summary.elapsedSeconds / 60);
  const secs = summary.elapsedSeconds % 60;
  const timeStr = `${mins}:${secs.toString().padStart(2, '0')}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="wood-panel rounded-2xl w-full max-w-md p-6 text-center">
        <div className="flex justify-center mb-2">
          <img
            src={GAME_ASSETS.emblemCrest}
            alt="剑阁战绩徽章"
            referrerPolicy="no-referrer"
            className="w-16 h-16 rounded-full border-3 border-[#F5B027] object-cover"
          />
        </div>
        <h2
          className={`font-display text-4xl text-stroke-sm ${
            isWin ? 'text-[#FFD452]' : 'text-[#F87171]'
          }`}
        >
          {isWin ? '横扫八荒 · 剑阁凯旋！' : '剑阁失守 · 孔明陨落'}
        </h2>
        <p className="text-xs text-[#DFC8A2] mt-1">
          {summary.heroName} · {DIFFICULTY_CONFIG[summary.difficulty].name} · 用时 {timeStr}
        </p>

        {/* 3 crisp tabular-nums mastery/progress tiles */}
        <div className="grid grid-cols-3 gap-2.5 my-5">
          <div className="bg-[#29170E] border border-[#7E572C] rounded-xl p-3">
            <div className="text-[11px] text-[#C8B28E]">抵达波次</div>
            <div className="font-cartoon-num text-2xl text-[#FFD452] tabular-nums mt-0.5">
              {summary.waveReached}/{summary.totalWaves}
            </div>
          </div>
          <div className="bg-[#29170E] border border-[#7E572C] rounded-xl p-3">
            <div className="text-[11px] text-[#C8B28E]">斩敌 / Boss</div>
            <div className="font-cartoon-num text-2xl text-[#4ADE80] tabular-nums mt-0.5">
              {summary.kills} / {summary.bossesSlain}
            </div>
          </div>
          <div className="bg-[#29170E] border border-[#7E572C] rounded-xl p-3">
            <div className="text-[11px] text-[#C8B28E]">战功总评</div>
            <div className="font-cartoon-num text-2xl text-[#38BDF8] tabular-nums mt-0.5">
              {summary.score.toLocaleString()}
            </div>
          </div>
        </div>

        <p className="text-xs text-[#E5D3B3] mb-5 tabular-nums">
          历史最高战功：{Math.max(bestScore, summary.score).toLocaleString()} · 铸造神器 {summary.artifactsForged} 件 · 降服灵兽 {summary.beastsTamed} 只
        </p>

        <div className="flex gap-3">
          <button
            type="button"
            onClick={onTitle}
            className="flex-1 py-3 rounded-xl bg-[#2A180F] border-2 border-[#7E572C] text-sm font-bold text-[#DFC8A2] hover:border-[#C89B54] cursor-pointer whitespace-nowrap"
          >
            返回主界面
          </button>
          <button
            type="button"
            data-start="true"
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
  onClose: () => void;
}> = ({ codex, onClose }) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
    <div className="wood-panel rounded-2xl w-full max-w-xl p-5">
      <div className="flex items-center justify-between pb-3 border-b border-[#8B6232]/60">
        <div className="flex items-center gap-2">
          <Trophy className="w-6 h-6 text-[#FFD452]" />
          <h2 className="font-display text-3xl text-[#FFD452] text-stroke-sm">八荒图鉴与战绩碑</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭图鉴"
          className="w-9 h-9 rounded-lg bg-[#2A180F] border border-[#8B6232] flex items-center justify-center text-[#F8EED8] cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="grid grid-cols-3 gap-2.5 my-4 text-center">
        <div className="bg-[#29170E] border border-[#7E572C] rounded-xl p-3">
          <div className="text-xs text-[#C8B28E]">最高波次</div>
          <div className="font-cartoon-num text-2xl text-[#FFD452] tabular-nums">{codex.bestWave}/18</div>
        </div>
        <div className="bg-[#29170E] border border-[#7E572C] rounded-xl p-3">
          <div className="text-xs text-[#C8B28E]">凯旋次数</div>
          <div className="font-cartoon-num text-2xl text-[#4ADE80] tabular-nums">{codex.victories}</div>
        </div>
        <div className="bg-[#29170E] border border-[#7E572C] rounded-xl p-3">
          <div className="text-xs text-[#C8B28E]">最高战功</div>
          <div className="font-cartoon-num text-2xl text-[#38BDF8] tabular-nums">
            {codex.bestScore.toLocaleString()}
          </div>
        </div>
      </div>

      <div className="bg-[#29170E] border border-[#7E572C] rounded-xl p-3.5 space-y-2.5 text-xs">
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
