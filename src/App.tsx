/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ForgeDrawer } from './components/ForgeDrawer';
import { GameHud } from './components/GameHud';
import { HeroSelectModal } from './components/HeroSelectModal';
import { NpcDialogModal } from './components/NpcDialogModal';
import { CodexModal, GameOverModal, PauseModal } from './components/StatusModals';
import { TitleScreen } from './components/TitleScreen';
import { ITEMS, WORLD_HEIGHT, WORLD_WIDTH } from './engine/data';
import {
  answerVillageQuiz,
  buildHudSnapshot,
  buyAttributeTome,
  buyShopItem,
  callNextWaveEarly,
  castHeroSkill,
  castMandateCard,
  createGameState,
  deliverMengdaLetter,
  forgeRecipe,
  fortifyKongming,
  interactGuanlu,
  issueMoveOrder,
  moveBagItem,
  setTimeScale,
  stepSimulation,
  swapBags,
  triggerTurtleEye,
  turnInHunterPelts,
  upgradeMandateLevel,
  upgradeTower,
  useConsumableItem,
  warpToZone,
} from './engine/simulation';
import {
  DifficultyId,
  GameScreenState,
  GameState,
  HeroId,
  HudSnapshot,
  InputState,
  NpcEntity,
  PersistentCodex,
  ZoneId,
} from './engine/types';
import { gameAudio } from './game/audio';
import { DioramaRenderer } from './game/renderer';
import { loadCodex, recordRunInCodex, unlockHeroInCodex } from './game/storage';

export default function App() {
  const [screen, setScreen] = useState<GameScreenState>('title');
  const [selectedHero, setSelectedHero] = useState<HeroId>('guanping');
  const [difficulty, setDifficulty] = useState<DifficultyId>('standard');
  const [bonusGiftActive, setBonusGiftActive] = useState(false);
  const [codex, setCodex] = useState<PersistentCodex>(() => loadCodex());
  const [codexOpen, setCodexOpen] = useState(false);
  const [forgeOpen, setForgeOpen] = useState(false);
  const [activeNpcId, setActiveNpcId] = useState<NpcEntity['id'] | null>(null);
  const [muted, setMuted] = useState(false);
  const [hud, setHud] = useState<HudSnapshot | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<GameState | null>(null);
  const rendererRef = useRef<DioramaRenderer | null>(null);
  const screenRef = useRef<GameScreenState>('title');
  const forgeOpenRef = useRef(false);
  const activeNpcRef = useRef<NpcEntity['id'] | null>(null);
  const recordedOutcomeRef = useRef(false);

  const keysRef = useRef<Set<string>>(new Set());
  const inputRef = useRef<InputState>({
    up: false,
    down: false,
    left: false,
    right: false,
    mouseWorldX: 1200,
    mouseWorldY: 1100,
  });

  // Mirror screen state to ref and document.body.dataset.state for testability
  useEffect(() => {
    screenRef.current = screen;
    document.body.dataset.state = screen;
  }, [screen]);

  useEffect(() => {
    forgeOpenRef.current = forgeOpen;
  }, [forgeOpen]);

  useEffect(() => {
    activeNpcRef.current = activeNpcId;
  }, [activeNpcId]);

  const startNewRun = useCallback(
    (heroOverride?: HeroId, diffOverride?: DifficultyId) => {
      const hId = heroOverride ?? selectedHero;
      const dId = diffOverride ?? difficulty;
      const st = createGameState({
        heroId: hId,
        difficulty: dId,
        seed: Date.now() & 0xfffffff,
        bonusGift: bonusGiftActive,
      });
      stateRef.current = st;
      recordedOutcomeRef.current = false;
      keysRef.current.clear();
      setForgeOpen(false);
      setActiveNpcId(null);
      setCodexOpen(false);
      setHud(buildHudSnapshot(st));
      setScreen('playing');
      document.body.dataset.state = 'playing';
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    },
    [selectedHero, difficulty, bonusGiftActive],
  );

  // Support ?autostart=1 query parameter to jump straight into active gameplay
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      startNewRun('guanping', 'standard');
    }
  }, [startNewRun]);

  // Isolated 60fps Canvas2D simulation & rendering loop (decoupled from React)
  useEffect(() => {
    if (!rendererRef.current) {
      rendererRef.current = new DioramaRenderer();
    }
    let rafId = 0;
    let lastTime = performance.now();
    let hudAccum = 0;

    const tick = (now: number) => {
      const rawDt = Math.max(0.001, (now - lastTime) / 1000);
      lastTime = now;

      const st = stateRef.current;
      const canvas = canvasRef.current;

      if (st && canvas && (screenRef.current === 'playing' || screenRef.current === 'paused' || screenRef.current === 'gameover')) {
        if (screenRef.current === 'playing') {
          const keys = keysRef.current;
          inputRef.current.up = keys.has('KeyW') || keys.has('ArrowUp');
          inputRef.current.down = keys.has('KeyS') || keys.has('ArrowDown');
          inputRef.current.left = keys.has('KeyA') || keys.has('ArrowLeft');
          inputRef.current.right = keys.has('KeyD') || keys.has('ArrowRight');

          stepSimulation(st, inputRef.current, rawDt);

          // Drain procedural sound events
          while (st.soundQueue.length > 0) {
            const ev = st.soundQueue.shift()!;
            gameAudio.play(ev);
          }

          // Check game outcome transition
          if (st.outcome !== 'playing' && st.summary && !recordedOutcomeRef.current) {
            recordedOutcomeRef.current = true;
            const beasts: string[] = [];
            if (st.quests.baihuSlain) beasts.push('白虎');
            if (st.quests.xuanwuSlain) beasts.push('玄武');
            if (st.quests.qinglongSlain) beasts.push('青龙');
            if (st.quests.zhuqueSlain) beasts.push('朱雀');
            if (st.quests.qilinSlain) beasts.push('麒麟');
            const updated = recordRunInCodex(st.summary, beasts, []);
            setCodex(updated);
            setHud(buildHudSnapshot(st));
            setScreen('gameover');
          }
        }

        // Render frame
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          const cssW = canvas.clientWidth || window.innerWidth;
          const cssH = canvas.clientHeight || window.innerHeight;
          const targetW = Math.round(cssW * dpr);
          const targetH = Math.round(cssH * dpr);
          if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
          }
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          rendererRef.current!.render(ctx, st, cssW, cssH);
        }

        // Throttle React HUD snapshots to ~10Hz
        hudAccum += rawDt;
        if (hudAccum >= 0.1) {
          hudAccum = 0;
          setHud(buildHudSnapshot(st));
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  // Unified Keyboard Input & Focus-Loss Key-Release Hygiene
  useEffect(() => {
    const clearKeys = () => {
      keysRef.current.clear();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      // Never hijack typing inside cipher input
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }

      if (e.code === 'KeyM') {
        setMuted((prev) => {
          const next = !prev;
          gameAudio.setMuted(next);
          return next;
        });
        return;
      }

      if (screenRef.current === 'paused') {
        if (e.code === 'Escape' || e.code === 'KeyP') {
          e.preventDefault();
          setScreen('playing');
        }
        return;
      }

      if (screenRef.current !== 'playing') return;
      const st = stateRef.current;
      if (!st) return;

      if (e.code === 'Escape') {
        e.preventDefault();
        if (activeNpcRef.current) {
          setActiveNpcId(null);
        } else if (forgeOpenRef.current) {
          setForgeOpen(false);
        } else {
          clearKeys();
          setScreen('paused');
        }
        return;
      }

      if (e.code === 'KeyP') {
        e.preventDefault();
        clearKeys();
        setScreen('paused');
        return;
      }

      // Movement held keys
      if (
        e.code === 'KeyW' ||
        e.code === 'KeyA' ||
        e.code === 'KeyS' ||
        e.code === 'KeyD' ||
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight'
      ) {
        keysRef.current.add(e.code);
        return;
      }

      // Edge-triggered one-shot controls (ignore OS auto-repeat)
      if (e.repeat) return;

      if (e.code === 'KeyQ') castHeroSkill(st, 0);
      else if (e.code === 'KeyW') return;
      else if (e.code === 'KeyE') castHeroSkill(st, 2);
      else if (e.code === 'KeyR') castHeroSkill(st, 3);
      else if (e.code === 'Digit4') castHeroSkill(st, 1);
      else if (e.code === 'Tab') {
        e.preventDefault();
        swapBags(st);
      } else if (e.code === 'KeyZ') castMandateCard(st, 0);
      else if (e.code === 'KeyX') castMandateCard(st, 1);
      else if (e.code === 'KeyC') castMandateCard(st, 2);
      else if (e.code === 'Digit1') useConsumableItem(st, 'hp_elixir');
      else if (e.code === 'Digit2') useConsumableItem(st, 'invuln_cloak');
      else if (e.code === 'Digit3') useConsumableItem(st, 'kongming_aegis');
      else if (e.code === 'KeyB') warpToZone(st, 'jiange');
      else if (e.code === 'F1') {
        e.preventDefault();
        warpToZone(st, 'village');
      } else if (e.code === 'F2') {
        e.preventDefault();
        warpToZone(st, 'beasts');
      } else if (e.code === 'F3') {
        e.preventDefault();
        warpToZone(st, 'newcity');
      } else if (e.code === 'F4') {
        e.preventDefault();
        warpToZone(st, 'tombs');
      } else if (e.code === 'KeyF') {
        setForgeOpen((v) => !v);
      } else if (e.code === 'KeyG') {
        const snap = buildHudSnapshot(st);
        if (snap.nearbyNpcId) setActiveNpcId(snap.nearbyNpcId);
      } else if (e.code === 'Space') {
        // Space triggers W skill cleanly since W is also Move Up in WASD!
        e.preventDefault();
        castHeroSkill(st, 1);
      }

      setHud(buildHudSnapshot(st));
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.code);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearKeys);
    document.addEventListener('visibilitychange', clearKeys);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearKeys);
      document.removeEventListener('visibilitychange', clearKeys);
    };
  }, []);

  // Live screenToWorld conversion via getBoundingClientRect
  const screenToWorld = useCallback((clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    const st = stateRef.current;
    if (!canvas || !st) return { x: 1200, y: 1200 };
    const rect = canvas.getBoundingClientRect();
    const camLeft = Math.max(0, Math.min(WORLD_WIDTH - rect.width, st.cameraX - rect.width / 2));
    const camTop = Math.max(0, Math.min(WORLD_HEIGHT - rect.height, st.cameraY - rect.height / 2));
    return {
      x: camLeft + (clientX - rect.left),
      y: camTop + (clientY - rect.top),
    };
  }, []);

  const handleCanvasPointerDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (screen !== 'playing' || !stateRef.current) return;
    const st = stateRef.current;
    const pos = screenToWorld(e.clientX, e.clientY);
    inputRef.current.mouseWorldX = pos.x;
    inputRef.current.mouseWorldY = pos.y;

    // Check if clicked directly on an NPC
    for (const npc of st.npcs) {
      if (Math.hypot(pos.x - npc.x, pos.y - npc.y) < 42) {
        if (Math.hypot(st.hero.x - npc.x, st.hero.y - npc.y) < 220) {
          setActiveNpcId(npc.id);
          return;
        }
      }
    }

    issueMoveOrder(st, pos.x, pos.y);
  };

  const syncHudNow = () => {
    if (stateRef.current) setHud(buildHudSnapshot(stateRef.current));
  };

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#24160F]">
      {/* Isolated Full-Viewport Game Canvas (Always Mounted when active) */}
      <canvas
        ref={canvasRef}
        data-testid="game-canvas"
        onMouseDown={handleCanvasPointerDown}
        onContextMenu={(e) => {
          e.preventDefault();
          handleCanvasPointerDown(e);
        }}
        className={`block w-full h-full cursor-pointer ${
          screen === 'title' || screen === 'hero_select' ? 'hidden' : ''
        }`}
      />

      {/* Screen: Title */}
      {screen === 'title' && (
        <TitleScreen
          selectedHero={selectedHero}
          difficulty={difficulty}
          onStartGame={() => startNewRun()}
          onOpenHeroSelect={() => setScreen('hero_select')}
          onOpenCodex={() => setCodexOpen(true)}
        />
      )}

      {/* Screen: Hero Select & Cipher */}
      {screen === 'hero_select' && (
        <HeroSelectModal
          selectedHero={selectedHero}
          difficulty={difficulty}
          codex={codex}
          bonusGiftActive={bonusGiftActive}
          onSelectHero={setSelectedHero}
          onSelectDifficulty={setDifficulty}
          onUnlockHero={(id) => setCodex(unlockHeroInCodex(id))}
          onActivateBonusGift={() => setBonusGiftActive(true)}
          onConfirmStart={() => startNewRun()}
          onClose={() => setScreen('title')}
        />
      )}

      {/* Playing HUD */}
      {(screen === 'playing' || screen === 'paused') && hud && (
        <GameHud
          hud={hud}
          stateRef={stateRef}
          muted={muted}
          forgeOpen={forgeOpen}
          onCastSkill={(idx) => {
            if (!stateRef.current) return;
            castHeroSkill(stateRef.current, idx);
            syncHudNow();
          }}
          onCastMandate={(idx) => {
            if (!stateRef.current) return;
            castMandateCard(stateRef.current, idx);
            syncHudNow();
          }}
          onSwapBags={() => {
            if (!stateRef.current) return;
            swapBags(stateRef.current);
            syncHudNow();
          }}
          onClickBagSlot={(bagIdx, slotIdx) => {
            const st = stateRef.current;
            if (!st) return;
            const itemId = st.hero.bags[bagIdx][slotIdx];
            if (!itemId) return;
            if (ITEMS[itemId]?.consumableEffect) {
              useConsumableItem(st, itemId);
              syncHudNow();
            }
          }}
          onMoveBagSlot={(bagIdx, slotIdx) => {
            const st = stateRef.current;
            if (!st) return;
            const targetBag = bagIdx === 0 ? 1 : 0;
            const emptyIdx = st.hero.bags[targetBag].findIndex((s) => s === null);
            moveBagItem(st, bagIdx, slotIdx, targetBag, emptyIdx === -1 ? 0 : emptyIdx);
            syncHudNow();
          }}
          onUseQuickConsumable={(itemId) => {
            if (!stateRef.current) return;
            useConsumableItem(stateRef.current, itemId);
            syncHudNow();
          }}
          onWarp={(zone: ZoneId) => {
            if (!stateRef.current) return;
            warpToZone(stateRef.current, zone);
            syncHudNow();
          }}
          onCallWaveEarly={() => {
            if (!stateRef.current) return;
            callNextWaveEarly(stateRef.current);
            syncHudNow();
          }}
          onCycleSpeed={() => {
            const st = stateRef.current;
            if (!st) return;
            const next = st.timeScale === 1 ? 1.5 : st.timeScale === 1.5 ? 2 : 1;
            setTimeScale(st, next);
            syncHudNow();
          }}
          onToggleForge={() => setForgeOpen((v) => !v)}
          onOpenNpc={(npcId) => setActiveNpcId(npcId)}
          onToggleMute={() => {
            setMuted((prev) => {
              const next = !prev;
              gameAudio.setMuted(next);
              return next;
            });
          }}
          onPause={() => {
            keysRef.current.clear();
            setScreen('paused');
          }}
          onRestart={() => startNewRun()}
          onMinimapClick={(wx, wy) => {
            if (!stateRef.current) return;
            issueMoveOrder(stateRef.current, wx, wy);
          }}
        />
      )}

      {/* Forge / Shop / Fortification Drawer */}
      {screen === 'playing' && forgeOpen && hud && (
        <ForgeDrawer
          hud={hud}
          onBuyItem={(itemId) => {
            if (!stateRef.current) return '未开局';
            const r = buyShopItem(stateRef.current, itemId);
            syncHudNow();
            return r.ok ? null : (r.reason ?? '购买失败');
          }}
          onForgeRecipe={(recId) => {
            if (!stateRef.current) return '未开局';
            const r = forgeRecipe(stateRef.current, recId);
            syncHudNow();
            return r.ok ? null : (r.reason ?? '铸造失败');
          }}
          onBuyTome={(attr) => {
            if (!stateRef.current) return '未开局';
            const r = buyAttributeTome(stateRef.current, attr);
            syncHudNow();
            return r.ok ? null : (r.reason ?? '购买失败');
          }}
          onUpgradeTower={(tid) => {
            if (!stateRef.current) return '未开局';
            const r = upgradeTower(stateRef.current, tid);
            syncHudNow();
            return r.ok ? null : (r.reason ?? '升级失败');
          }}
          onFortifyKongming={() => {
            if (!stateRef.current) return '未开局';
            const r = fortifyKongming(stateRef.current);
            syncHudNow();
            return r.ok ? null : (r.reason ?? '加固失败');
          }}
          onUpgradeMandate={() => {
            if (!stateRef.current) return '未开局';
            const r = upgradeMandateLevel(stateRef.current);
            syncHudNow();
            return r.ok ? null : (r.reason ?? '升阶失败');
          }}
          onClose={() => setForgeOpen(false)}
        />
      )}

      {/* NPC Interactive Quest Modal */}
      {screen === 'playing' && activeNpcId && hud && (
        <NpcDialogModal
          npcId={activeNpcId}
          hud={hud}
          onAnswerQuiz={(qIdx, choiceIdx) => {
            const res = answerVillageQuiz(stateRef.current!, qIdx, choiceIdx);
            syncHudNow();
            return res;
          }}
          onTriggerTurtleEye={() => {
            const res = triggerTurtleEye(stateRef.current!);
            syncHudNow();
            return res;
          }}
          onTurnInPelts={() => {
            const res = turnInHunterPelts(stateRef.current!);
            syncHudNow();
            return res;
          }}
          onDeliverMengda={() => {
            const res = deliverMengdaLetter(stateRef.current!);
            syncHudNow();
            return res;
          }}
          onInteractGuanlu={(action) => {
            const res = interactGuanlu(stateRef.current!, action);
            syncHudNow();
            return res;
          }}
          onOpenForge={() => setForgeOpen(true)}
          onClose={() => setActiveNpcId(null)}
        />
      )}

      {/* Pause Modal */}
      {screen === 'paused' && (
        <PauseModal
          onResume={() => setScreen('playing')}
          onRestart={() => startNewRun()}
          onTitle={() => setScreen('title')}
        />
      )}

      {/* Victory / Defeat Modal */}
      {screen === 'gameover' && hud?.summary && (
        <GameOverModal
          summary={hud.summary}
          bestScore={codex.bestScore}
          onPlayAgain={() => startNewRun()}
          onTitle={() => setScreen('title')}
        />
      )}

      {/* Codex Modal */}
      {codexOpen && <CodexModal codex={codex} onClose={() => setCodexOpen(false)} />}
    </main>
  );
}
