/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ForgeDrawer } from './components/ForgeDrawer';
import { DEFAULT_BOT_COUNT, SquadReport, type BotCount } from './components/Squad';
import { GameHud } from './components/GameHud';
import { HeroSelectModal } from './components/HeroSelectModal';
import { NpcDialogModal } from './components/NpcDialogModal';
import {
  CodexModal,
  CodexSaveNotice,
  GameOverModal,
  LeaveBattleModal,
  PauseModal,
} from './components/StatusModals';
import { TitleScreen } from './components/TitleScreen';
import { ITEMS } from './engine/data';
import {
  answerVillageQuiz,
  buildHudSnapshot,
  buyAttributeTome,
  buyShopItem,
  callNextWaveEarly,
  cancelMoveOrder,
  castHeroSkill,
  castMandateCard,
  createGameState,
  openNpcSession,
  closeNpcSession,
  validNpcSession,
  upgradeMengdaCity,
  deliverMengdaLetter,
  forgeRecipe,
  fortifyKongming,
  interactGuanlu,
  issueMoveOrder,
  issueOpeningOrder,
  moveBagItem,
  selectMandateReserve,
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
  ZoneId,
} from './engine/types';
import { gameAudio } from './game/audio';
import { DioramaRenderer } from './game/renderer';
import { CLEANSE_CODE, MANDATE_CODES, MANDATE_RESERVE_CODE, MANDATE_SLOT_LOCK_MS, SKILL_CODES } from './game/keys';
import { touchDirection } from './game/touchMovement';
import { Camera, getCamera, unproject } from './game/viewport';
import { CODEX_STORAGE_KEY, createCodexStore } from './game/storage';

type BattleExit = {
  action: 'restart' | 'title';
  previous: 'playing' | 'paused';
};

type Screen = GameScreenState | BattleExit;

type RunSettings = {
  botCount: BotCount;
  heroId: HeroId;
  difficulty: DifficultyId;
  bonusGift: boolean;
};

type Drawer = 'map' | 'bag' | null;

type ActionResult = { ok: boolean; reason?: string };
type TouchGesture = { id: number; startX: number; startY: number; dragged: boolean; moveOnly: boolean };

const MOVE_CODES = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
const WARP_CODES: Partial<Record<string, ZoneId>> = {
  KeyB: 'jiange',
  F1: 'village',
  F2: 'beasts',
  F3: 'newcity',
  F4: 'tombs',
};
const ITEM_CODES: Partial<Record<string, string>> = {
  Digit1: 'hp_elixir',
  Digit2: 'invuln_cloak',
  Digit3: 'kongming_aegis',
  [CLEANSE_CODE]: 'sun_moon_wheel',
};

function isPageFocus(target: EventTarget | null): boolean {
  return target === document.body || target === document.documentElement;
}

export default function App() {
  const [activeScreen, setActiveScreen] = useState<Screen>('title');
  const battleExit = typeof activeScreen === 'object' ? activeScreen : null;
  const screen = typeof activeScreen === 'object' ? 'paused' : activeScreen;
  const [botCount, setBotCount] = useState<BotCount>(DEFAULT_BOT_COUNT);
  const [selectedHero, setSelectedHero] = useState<HeroId>('guanping');
  const [difficulty, setDifficulty] = useState<DifficultyId>('standard');
  const [bonusGiftActive, setBonusGiftActive] = useState(false);
  const [codexStore] = useState(createCodexStore);
  const [{ codex, saveIssue }, setCodexSnapshot] = useState(codexStore.getSnapshot);
  const [codexOpen, setCodexOpen] = useState(false);
  const [forgeOpen, setForgeOpen] = useState(false);
  const [drawer, setDrawer] = useState<Drawer>(null);
  const [moveOnly, setMoveOnly] = useState(false);
  const [notices, setNotices] = useState<Record<string, string>>({});
  const [activeNpcId, setActiveNpcId] = useState<NpcEntity['id'] | null>(null);
  const [muted, setMuted] = useState(false);
  const [hud, setHud] = useState<HudSnapshot | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cameraRef = useRef<Camera | null>(null);
  const stateRef = useRef<GameState | null>(null);
  const rendererRef = useRef<DioramaRenderer | null>(null);
  const screenRef = useRef<Screen>('title');
  const startOptionsRef = useRef<RunSettings | null>(null);
  const nextSeedRef = useRef(Date.now() >>> 0);
  const runIdRef = useRef(0);
  const autostartCheckedRef = useRef(false);
  const slotLockUntil = useRef([0, 0, 0]);
  const lastTransitionClick = useRef<{ x: number; y: number; time: number } | null>(null);
  const forgeOpenRef = useRef(false);
  const drawerRef = useRef<Drawer>(null);
  const activeNpcRef = useRef<NpcEntity['id'] | null>(null);
  const npcSessionRef = useRef<number | null>(null);
  const recordedOutcomeRef = useRef(false);
  const keysRef = useRef<Set<string>>(new Set());
  const gestureRef = useRef<TouchGesture | null>(null);
  const secondaryTap = useRef<{ id: number; button: HTMLButtonElement; x: number; y: number } | null>(null);
  const moveOnlyRef = useRef(false);
  const moveHoldRef = useRef<{ id: number; consumed: boolean; released: boolean } | null>(null);
  const noticeTimers = useRef(new Map<string, { reason: string; time: number; timer: number }>());
  const inputRef = useRef<InputState>({
    up: false,
    down: false,
    left: false,
    right: false,
    mouseWorldX: 1200,
    mouseWorldY: 1100,
  });

  const updateMoveOnly = useCallback((next: boolean) => {
    moveOnlyRef.current = next;
    setMoveOnly(next);
  }, []);

  const clearBattleInput = useCallback(() => {
    keysRef.current.clear();
    gestureRef.current = null;
    secondaryTap.current = null;
    moveHoldRef.current = null;
    inputRef.current.direction = undefined;
    updateMoveOnly(false);
  }, [updateMoveOnly]);

  const changeForge = useCallback((open: boolean) => {
    forgeOpenRef.current = open;
    clearBattleInput();
    setForgeOpen(open);
  }, [clearBattleInput]);

  const changeDrawer = useCallback((next: Drawer) => {
    drawerRef.current = next;
    clearBattleInput();
    setDrawer(next);
  }, [clearBattleInput]);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      gameAudio.setMuted(next);
      return next;
    });
  }, []);

  const clearNotice = useCallback((target: string) => {
    const prior = noticeTimers.current.get(target);
    if (!prior) return;
    window.clearTimeout(prior.timer);
    noticeTimers.current.delete(target);
    setNotices(prev => {
      const next = { ...prev };
      delete next[target];
      return next;
    });
  }, []);

  const showNotice = useCallback((target: string, message: string) => {
    const reason = message.startsWith('冷却中') ? '冷却中' : message;
    const time = performance.now();
    const last = noticeTimers.current.get(target);
    if (last && last.reason === reason && time - last.time < 300) return;
    if (last) window.clearTimeout(last.timer);
    const timer = window.setTimeout(() => clearNotice(target), 600);
    noticeTimers.current.set(target, { reason, time, timer });
    setNotices(prev => ({ ...prev, [target]: message }));
  }, [clearNotice]);

  const cancelTimers = useCallback(() => {
    for (const entry of noticeTimers.current.values()) window.clearTimeout(entry.timer);
    noticeTimers.current.clear();
  }, []);

  const openNpc = useCallback((npcId: NpcEntity['id']) => {
    const st = stateRef.current;
    if (!st || screenRef.current !== 'playing' || forgeOpenRef.current || drawerRef.current) return;
    const id = openNpcSession(st, npcId);
    if (id === null) {
      showNotice('npc', '请先靠近这位人物再交谈。');
      return;
    }
    clearBattleInput();
    npcSessionRef.current = id;
    activeNpcRef.current = npcId;
    setActiveNpcId(npcId);
  }, [clearBattleInput, showNotice]);

  const closeNpc = useCallback(() => {
    if (stateRef.current) closeNpcSession(stateRef.current);
    npcSessionRef.current = null;
    activeNpcRef.current = null;
    setActiveNpcId(null);
  }, []);

  const canFight = useCallback(() => (
    screenRef.current === 'playing' && !forgeOpenRef.current && !drawerRef.current && !activeNpcRef.current
  ), []);

  const performAction = useCallback((target: string, act: (st: GameState) => ActionResult, insideBag = false) => {
    const st = stateRef.current;
    if (!st || (!canFight() && !(insideBag && screenRef.current === 'playing' && drawerRef.current === 'bag'))) return;
    const result = act(st);
    if (!result.ok) {
      showNotice(target, result.reason ?? '无法使用');
    } else clearNotice(target);
    setHud(buildHudSnapshot(st));
  }, [canFight, clearNotice, showNotice]);

  const activateSkill = useCallback((idx: 0 | 1 | 2 | 3) => {
    performAction(`skill-${idx}`, (st) => (
      st.hero.dead ? { ok: false, reason: '英雄阵亡中' } : castHeroSkill(st, idx)
    ));
  }, [performAction]);

  const activateMandate = useCallback((idx: 0 | 1 | 2, version: number) => {
    // The next physical click targets the replacement card even when React remounts the button.
    const now = performance.now();
    if (slotLockUntil.current[idx] > now) return;
    performAction(`mandate-${idx}`, (st) => {
      const result = castMandateCard(st, idx, version);
      if (result.ok) slotLockUntil.current[idx] = now + MANDATE_SLOT_LOCK_MS;
      return result;
    });
  }, [performAction]);

  const selectReserve = useCallback((choice: 0 | 1, version: number) => {
    const st = stateRef.current;
    if (st && canFight() && selectMandateReserve(st, choice, version)) {
      setHud(buildHudSnapshot(st));
    }
  }, [canFight]);

  const activateItem = useCallback((itemId: string, insideBag = false) => {
    performAction(`item-${itemId}`, (st) => useConsumableItem(st, itemId), insideBag);
  }, [performAction]);

  useEffect(() => cancelTimers, [cancelTimers]);

  const setScreen = useCallback((nextScreen: Screen) => {
    clearBattleInput();
    screenRef.current = nextScreen;
    setActiveScreen(nextScreen);
    document.body.dataset.state = typeof nextScreen === 'object' ? 'paused' : nextScreen;
  }, [clearBattleInput]);

  useEffect(() => {
    document.body.dataset.state = 'title';
  }, []);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === CODEX_STORAGE_KEY) {
        setCodexSnapshot(codexStore.refresh());
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [codexStore]);

  const startNewRun = useCallback((options: RunSettings) => {
    const seed = nextSeedRef.current;
    nextSeedRef.current = (seed + 1) >>> 0;
    const st = createGameState({ ...options, seed });
    stateRef.current = st;
    slotLockUntil.current.fill(0);
    startOptionsRef.current = options;
    runIdRef.current++;
    recordedOutcomeRef.current = false;
    cameraRef.current = null;
    changeForge(false);
    changeDrawer(null);
    closeNpc();
    cancelTimers();
    setNotices({});
    setCodexOpen(false);
    setHud(buildHudSnapshot(st));
    setScreen('playing');
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }, [cancelTimers, changeDrawer, changeForge, closeNpc, setScreen]);

  const startSelectedRun = () => {
    if (screenRef.current === 'title' || screenRef.current === 'hero_select') {
      startNewRun({ botCount, heroId: selectedHero, difficulty, bonusGift: bonusGiftActive });
    }
  };

  const pauseBattle = useCallback(() => {
    if (screenRef.current !== 'playing') return;
    setScreen('paused');
  }, [setScreen]);

  const requestBattleExit = (action: BattleExit['action']) => {
    const previous = screenRef.current;
    if (previous !== 'playing' && previous !== 'paused') return;
    setScreen({ action, previous });
  };

  const leaveBattle = (destination: BattleExit | 'gameover', action: BattleExit['action']) => {
    if (screenRef.current !== destination) return;
    if (action === 'restart' && startOptionsRef.current) startNewRun(startOptionsRef.current);
    if (action === 'title') {
      stateRef.current = null;
      setScreen('title');
    }
  };

  // Support ?autostart=1 query parameter to jump straight into active gameplay
  useEffect(() => {
    if (autostartCheckedRef.current) return;
    autostartCheckedRef.current = true;
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      startNewRun({ botCount: DEFAULT_BOT_COUNT, heroId: 'guanping', difficulty: 'standard', bonusGift: false });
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

      const active = screenRef.current;

      if (st && canvas && active !== 'title' && active !== 'hero_select') {
        const npcId = activeNpcRef.current;
        if (active === 'playing' && !drawerRef.current && !forgeOpenRef.current && (!npcId || npcId === 'village_chief')) {
          const keys = keysRef.current;
          inputRef.current.up = keys.has('KeyW') || keys.has('ArrowUp');
          inputRef.current.down = keys.has('KeyS') || keys.has('ArrowDown');
          inputRef.current.left = keys.has('KeyA') || keys.has('ArrowLeft');
          inputRef.current.right = keys.has('KeyD') || keys.has('ArrowRight');

          const wasAlive = !st.hero.dead;
          stepSimulation(st, inputRef.current, rawDt);
          if (wasAlive && st.hero.dead) clearBattleInput();
          if (npcSessionRef.current !== null && !validNpcSession(st, npcSessionRef.current)) closeNpc();

          // Check game outcome transition
          if (st.outcome !== 'playing' && st.summary && !recordedOutcomeRef.current) {
            recordedOutcomeRef.current = true;
            const beasts: string[] = [];
            if (st.quests.baihuSlain) beasts.push('白虎');
            if (st.quests.xuanwuSlain) beasts.push('玄武');
            if (st.quests.qinglongSlain) beasts.push('青龙');
            if (st.quests.zhuqueSlain) beasts.push('朱雀');
            if (st.quests.qilinSlain) beasts.push('麒麟');
            setCodexSnapshot(codexStore.recordRun(String(runIdRef.current), {
              summary: st.summary,
              beasts,
              artifacts: st.forgedItemIds,
            }));
            setHud(buildHudSnapshot(st));
            lastTransitionClick.current = null;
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
          const camera = getCamera(st, cssW, cssH);
          rendererRef.current!.render(ctx, st, cssW, cssH, camera);
          cameraRef.current = camera;
        }

        // Commit the visual response before starting the same frame's audio.
        if (active === 'playing') gameAudio.playQueued(st.soundQueue);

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
  }, [clearBattleInput, closeNpc, codexStore, setScreen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return;
      if (typeof screenRef.current === 'object') return;

      if (e.code === 'KeyM' && isPageFocus(e.target) && (screenRef.current === 'playing' || screenRef.current === 'paused')) {
        if (!e.repeat) toggleMute();
        return;
      }

      if (screenRef.current === 'paused') {
        if (e.code === 'Escape' || (e.code === 'KeyP' && isPageFocus(e.target))) {
          e.preventDefault();
          if (!e.repeat) setScreen('playing');
        }
        return;
      }

      const st = stateRef.current;
      if (screenRef.current !== 'playing' || !st) return;
      if (e.code === 'Escape') {
        e.preventDefault();
        if (e.repeat) return;
        if (activeNpcRef.current) closeNpc();
        else if (forgeOpenRef.current) changeForge(false);
        else if (drawerRef.current) changeDrawer(null);
        else if (moveOnlyRef.current || gestureRef.current) clearBattleInput();
        else pauseBattle();
        return;
      }

      const zone = WARP_CODES[e.code];
      const movement = MOVE_CODES.has(e.code);
      if (activeNpcRef.current === 'village_chief' && (movement || zone)) {
        if (e.repeat) return;
        closeNpc();
      } else if (activeNpcRef.current || !isPageFocus(e.target)) return;
      if (forgeOpenRef.current) {
        if (e.code === 'KeyF' && !e.repeat) changeForge(false);
        return;
      }
      if (drawerRef.current) return;

      if (movement) {
        e.preventDefault();
        if (!e.repeat && !st.hero.dead) {
          keysRef.current.add(e.code);
          cancelMoveOrder(st);
        }
        return;
      }
      const skill = SKILL_CODES[e.code];
      const mandate = MANDATE_CODES[e.code];
      const reserve = e.code === MANDATE_RESERVE_CODE;
      const item = ITEM_CODES[e.code];
      if (e.repeat) {
        if (zone || skill !== undefined || (e.code === 'Tab' && !e.shiftKey)) e.preventDefault();
        return;
      }
      if (skill !== undefined) {
        e.preventDefault();
        activateSkill(skill);
        return;
      }
      if (mandate !== undefined) {
        activateMandate(mandate, st.mandateVersion);
        return;
      }
      if (reserve) {
        selectReserve(st.mandateChoice === 0 ? 1 : 0, st.mandateVersion);
        return;
      }
      if (item !== undefined) {
        activateItem(item);
        return;
      }
      if (zone) {
        e.preventDefault();
        clearBattleInput();
        warpToZone(st, zone);
      } else if (e.code === 'KeyP') {
        e.preventDefault();
        pauseBattle();
      } else if (e.code === 'KeyF') {
        changeForge(true);
      } else if (e.code === 'KeyG') {
        const snap = buildHudSnapshot(st);
        if (snap.nearbyNpcId) openNpc(snap.nearbyNpcId);
      } else if (e.code === 'Tab' && !e.shiftKey) {
        e.preventDefault();
        swapBags(st);
      } else {
        return;
      }

      setHud(buildHudSnapshot(st));
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.code);
    };
    const onFocus = (e: FocusEvent) => {
      if (e.target instanceof Element && !isPageFocus(e.target)) {
        clearBattleInput();
      }
    };
    const onPointerUp = (e: PointerEvent) => {
      const hold = moveHoldRef.current;
      if (hold?.id === e.pointerId) hold.released = true;
    };
    const onPointerCancel = (e: PointerEvent) => {
      if (secondaryTap.current?.id === e.pointerId) secondaryTap.current = null;
      if (e.pointerId === gestureRef.current?.id || e.pointerId === moveHoldRef.current?.id) clearBattleInput();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearBattleInput);
    window.addEventListener('pointerup', onPointerUp, true);
    window.addEventListener('pointercancel', onPointerCancel, true);
    document.addEventListener('focusin', onFocus);
    document.addEventListener('visibilitychange', clearBattleInput);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearBattleInput);
      window.removeEventListener('pointerup', onPointerUp, true);
      window.removeEventListener('pointercancel', onPointerCancel, true);
      document.removeEventListener('focusin', onFocus);
      document.removeEventListener('visibilitychange', clearBattleInput);
    };
  }, [activateItem, activateMandate, activateSkill, changeDrawer, changeForge, clearBattleInput, closeNpc, openNpc, pauseBattle, selectReserve, setScreen, toggleMute]);

  const screenToWorld = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const camera = cameraRef.current;
    if (!camera) return null;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    if (x < camera.x || y < camera.y || x >= camera.x + camera.width || y >= camera.y + camera.height) return null;
    return unproject(camera, x, y);
  };

  const guardNextClick = (e: React.MouseEvent) => {
    lastTransitionClick.current = { x: e.clientX, y: e.clientY, time: e.timeStamp };
  };

  const consumeMoveOnly = () => {
    if (moveHoldRef.current) moveHoldRef.current.consumed = true;
    updateMoveOnly(false);
  };

  const canvasOrder = (
    e: React.PointerEvent<HTMLCanvasElement>,
    pos: { x: number; y: number },
    moveOnlyOrder: boolean,
  ) => {
    const st = stateRef.current;
    if (!st) return;
    if (activeNpcRef.current === 'village_chief') closeNpc();
    inputRef.current.mouseWorldX = pos.x;
    inputRef.current.mouseWorldY = pos.y;

    if (!moveOnlyOrder) {
      const npc = st.npcs.find((candidate) => Math.hypot(pos.x - candidate.x, pos.y - candidate.y) < 42);
      if (npc) {
        openNpc(npc.id);
        if (activeNpcRef.current === npc.id) guardNextClick(e);
        return;
      }
    }
    issueMoveOrder(st, pos.x, pos.y, moveOnlyOrder);
  };

  const canUseCanvas = () => (
    screenRef.current === 'playing' && !forgeOpenRef.current && !drawerRef.current &&
    (!activeNpcRef.current || activeNpcRef.current === 'village_chief') &&
    stateRef.current?.outcome === 'playing' && !stateRef.current.hero.dead
  );

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!canUseCanvas() || gestureRef.current || (e.button !== 0 && e.button !== 2)) return;
    const pos = screenToWorld(e);
    if (!pos) return;
    const hold = moveHoldRef.current;
    const armed = moveOnlyRef.current || !!(hold && !hold.released && !hold.consumed);
    if (e.pointerType === 'mouse' || e.button === 2) {
      if (armed) consumeMoveOnly();
      canvasOrder(e, pos, e.button === 2 || armed);
      return;
    }

    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    gestureRef.current = { id: e.pointerId, startX: e.clientX, startY: e.clientY, dragged: false, moveOnly: armed };
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const gesture = gestureRef.current;
    if (!gesture || gesture.id !== e.pointerId) return;
    if (!canUseCanvas()) {
      clearBattleInput();
      return;
    }
    const direction = touchDirection(e.clientX - gesture.startX, e.clientY - gesture.startY);
    inputRef.current.direction = direction ?? undefined;
    if (!direction || gesture.dragged) return;
    gesture.dragged = true;
    if (activeNpcRef.current === 'village_chief') closeNpc();
    if (stateRef.current) cancelMoveOrder(stateRef.current);
    if (gesture.moveOnly) consumeMoveOnly();
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const gesture = gestureRef.current;
    if (!gesture || gesture.id !== e.pointerId) return;
    gestureRef.current = null;
    inputRef.current.direction = undefined;
    if (gesture.dragged || !canUseCanvas()) return;
    if (touchDirection(e.clientX - gesture.startX, e.clientY - gesture.startY)) {
      if (stateRef.current) cancelMoveOrder(stateRef.current);
      if (gesture.moveOnly) consumeMoveOnly();
      return;
    }
    const pos = screenToWorld(e);
    if (!pos) return;
    if (gesture.moveOnly) consumeMoveOnly();
    canvasOrder(e, pos, gesture.moveOnly);
  };

  const syncHudNow = () => {
    if (stateRef.current) setHud(buildHudSnapshot(stateRef.current));
  };

  const renderedNpcSession = npcSessionRef.current;
  const npcState = stateRef.current;
  const hudRunId = runIdRef.current;
  const isCurrentRun = () => runIdRef.current === hudRunId;
  const currentSession = () => npcState === stateRef.current ? renderedNpcSession ?? undefined : undefined;

  const preventClickThrough = (event: React.MouseEvent, pointerDown = false) => {
    const last = lastTransitionClick.current;
    if (
      !last ||
      (!pointerDown && event.detail === 0) ||
      event.timeStamp - last.time > 500 ||
      Math.hypot(event.clientX - last.x, event.clientY - last.y) > 8
    ) return false;
    event.preventDefault();
    event.stopPropagation();
    return true;
  };

  const retrySave = () => setCodexSnapshot(codexStore.retry());
  const saveNotice = saveIssue && <CodexSaveNotice issue={saveIssue} onRetry={retrySave} />;

  return (
    <main
      className="relative w-full h-full overflow-hidden bg-[#24160F]"
      onPointerDownCapture={(event) => {
        if (preventClickThrough(event, true)) return;
        if (event.pointerType === 'mouse') gameAudio.unlock();
        // A second touch has no compatibility click while the first finger is steering.
        if (event.pointerType === 'touch' && !event.isPrimary && canFight() && gestureRef.current &&
            !secondaryTap.current && event.target instanceof Element) {
          const button = event.target.closest<HTMLButtonElement>('button[data-action]');
          if (button && !button.disabled) {
            event.preventDefault();
            button.setPointerCapture(event.pointerId);
            secondaryTap.current = { id: event.pointerId, button, x: event.clientX, y: event.clientY };
          }
        }
        if (
          canFight() && event.button === 0 && event.target instanceof Element &&
          event.target.closest('[data-move-only]') && (!moveHoldRef.current || moveHoldRef.current.released)
        ) {
          moveHoldRef.current = { id: event.pointerId, consumed: false, released: false };
        }
      }}
      onPointerMoveCapture={(event) => {
        const tap = secondaryTap.current;
        if (tap?.id === event.pointerId && touchDirection(event.clientX - tap.x, event.clientY - tap.y)) {
          secondaryTap.current = null;
        }
      }}
      onPointerUpCapture={(event) => {
        if (event.pointerType !== 'mouse') gameAudio.unlock();
        const tap = secondaryTap.current;
        if (tap?.id !== event.pointerId) return;
        secondaryTap.current = null;
        event.preventDefault();
        if (canFight() && tap.button.contains(document.elementFromPoint(event.clientX, event.clientY)) &&
            !touchDirection(event.clientX - tap.x, event.clientY - tap.y)) tap.button.click();
      }}
      onMouseDownCapture={preventClickThrough}
      onClickCapture={(event) => {
        if (preventClickThrough(event)) return;
        if (event.detail > 0 && event.target instanceof Element && event.target.closest('[data-move-only]')) {
          const consumed = moveHoldRef.current?.consumed;
          moveHoldRef.current = null;
          if (consumed) {
            event.preventDefault();
            event.stopPropagation();
            return;
          }
        }
        if (
          event.detail > 0 &&
          event.target instanceof Element &&
          event.target.closest('[data-guard-click], [role=dialog] button, [data-start]')
        ) {
          guardNextClick(event);
        }
      }}
      onKeyDownCapture={(event) => {
        if (!event.repeat && !event.nativeEvent.isComposing) gameAudio.unlock();
        if (
          event.repeat &&
          (event.code === 'Enter' || event.code === 'Space') &&
          event.target instanceof HTMLButtonElement
        ) {
          event.preventDefault();
        }
      }}
    >
      {/* Isolated Full-Viewport Game Canvas (Always Mounted when active) */}
      <canvas
        ref={canvasRef}
        data-testid="game-canvas"
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={handleCanvasPointerUp}
        onLostPointerCapture={(e) => {
          if (gestureRef.current?.id === e.pointerId) clearBattleInput();
        }}
        onContextMenu={(e) => {
          e.preventDefault();
        }}
        className={`block w-full h-full touch-none cursor-pointer ${
          screen === 'title' || screen === 'hero_select' ? 'hidden' : ''
        }`}
      />

      {/* Screen: Title */}
      {screen === 'title' && (
        <TitleScreen
          disabled={codexOpen}
          botCount={botCount}
          onBotCount={setBotCount}
          selectedHero={selectedHero}
          difficulty={difficulty}
          onStartGame={startSelectedRun}
          onOpenHeroSelect={() => setScreen('hero_select')}
          onOpenCodex={() => setCodexOpen(true)}
        />
      )}

      {/* Screen: Hero Select & Cipher */}
      {screen === 'hero_select' && (
        <HeroSelectModal
          botCount={botCount}
          onBotCount={setBotCount}
          selectedHero={selectedHero}
          difficulty={difficulty}
          codex={codex}
          bonusGiftActive={bonusGiftActive}
          onSelectHero={setSelectedHero}
          onSelectDifficulty={setDifficulty}
          onUnlockHero={(id) => setCodexSnapshot(codexStore.unlockHero(id))}
          onActivateBonusGift={() => setBonusGiftActive(true)}
          onConfirmStart={startSelectedRun}
          saveNotice={saveNotice}
          onClose={() => setScreen('title')}
        />
      )}

      {/* Playing HUD */}
      {(screen === 'playing' || screen === 'paused') && hud && (
        <div inert={screen !== 'playing' || activeNpcId !== null || forgeOpen}>
          <GameHud
            key={hudRunId}
            hud={hud}
            stateRef={stateRef}
            muted={muted}
            forgeOpen={forgeOpen}
            drawer={drawer}
            onDrawerChange={changeDrawer}
            moveOnly={moveOnly}
            onMoveToggle={() => {
              if (canFight()) updateMoveOnly(!moveOnlyRef.current);
            }}
            notices={notices}
            onCastSkill={activateSkill}
            onCastMandate={(idx, version) => {
              if (isCurrentRun()) activateMandate(idx, version);
            }}
            onSelectReserve={(choice, version) => {
              if (isCurrentRun()) selectReserve(choice, version);
            }}
            onOpeningOrder={(choice) => {
              if (isCurrentRun()) performAction('opening', st => issueOpeningOrder(st, choice, hud.wave));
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
              if (ITEMS[itemId]?.consumableEffect) activateItem(itemId, true);
            }}
            onMoveBagSlot={(bagIdx, slotIdx) => {
              const st = stateRef.current;
              if (!st) return;
              const targetBag = bagIdx === 0 ? 1 : 0;
              const emptyIdx = st.hero.bags[targetBag].findIndex((s) => s === null);
              moveBagItem(st, bagIdx, slotIdx, targetBag, emptyIdx === -1 ? 0 : emptyIdx);
              syncHudNow();
            }}
            onUseQuickConsumable={(itemId) => activateItem(itemId, true)}
            onWarp={(zone: ZoneId) => {
              if (!stateRef.current || !(canFight() || drawerRef.current === 'map')) return;
              clearBattleInput();
              if (warpToZone(stateRef.current, zone) && drawerRef.current === 'map') changeDrawer(null);
              syncHudNow();
            }}
            onCallWaveEarly={() => {
              if (!isCurrentRun() || !stateRef.current || !canFight()) return;
              callNextWaveEarly(stateRef.current, hud.wave);
              syncHudNow();
            }}
            onCycleSpeed={() => {
              const st = stateRef.current;
              if (!st || !canFight()) return;
              const next = st.timeScale === 1 ? 1.5 : st.timeScale === 1.5 ? 2 : 1;
              setTimeScale(st, next);
              syncHudNow();
            }}
            onToggleForge={() => {
              if (canFight()) changeForge(true);
            }}
            onOpenNpc={openNpc}
            onToggleMute={toggleMute}
            onPause={pauseBattle}
            onRestart={() => requestBattleExit('restart')}
            onMinimapClick={(wx, wy) => {
              const st = stateRef.current;
              if (!st || st.hero.dead || !(canFight() || drawerRef.current === 'map')) return;
              issueMoveOrder(st, wx, wy, true);
              if (drawerRef.current === 'map') changeDrawer(null);
            }}
          />
        </div>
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
          onBuyTome={(attr, count, requestId) => {
            if (!stateRef.current) return '未开局';
            const r = buyAttributeTome(stateRef.current, attr, count, requestId);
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
          onClose={() => changeForge(false)}
        />
      )}

      {/* NPC Interactive Quest Modal */}
      {screen === 'playing' && activeNpcId && hud && npcState && (
        <NpcDialogModal
          key={renderedNpcSession}
          npcId={activeNpcId}
          hud={hud}
          onAnswerQuiz={(qIdx, choiceIdx) => {
            const res = answerVillageQuiz(npcState, qIdx, choiceIdx, currentSession());
            syncHudNow();
            return res;
          }}
          onTriggerTurtleEye={() => {
            const res = triggerTurtleEye(npcState, currentSession());
            syncHudNow();
            return res;
          }}
          onTurnInPelts={() => {
            const res = turnInHunterPelts(npcState, currentSession());
            syncHudNow();
            return res;
          }}
          onDeliverMengda={() => {
            const res = deliverMengdaLetter(npcState, currentSession());
            if (res.ok) closeNpc();
            syncHudNow();
            return res;
          }}
          onUpgradeMengda={() => {
            const res = upgradeMengdaCity(npcState, currentSession());
            if (res.ok) closeNpc();
            syncHudNow();
            return res;
          }}
          onInteractGuanlu={(action) => {
            const res = interactGuanlu(npcState, action, currentSession());
            syncHudNow();
            return res;
          }}
          onOpenForge={() => { if (stateRef.current && validNpcSession(stateRef.current, currentSession(), 'blacksmith')) { closeNpc(); changeForge(true); } }}
          onClose={() => { if (currentSession() === npcSessionRef.current) closeNpc(); }}
        />
      )}

      {/* Pause Modal */}
      {screen === 'paused' && !battleExit && (
        <PauseModal
          squad={<SquadReport allies={stateRef.current?.allies ?? []} />}
          onResume={() => {
            if (screenRef.current === 'paused') setScreen('playing');
          }}
          onRestart={() => requestBattleExit('restart')}
          onTitle={() => requestBattleExit('title')}
        />
      )}
      {battleExit && (
        <LeaveBattleModal
          action={battleExit.action}
          onCancel={() => {
            if (screenRef.current === battleExit) setScreen(battleExit.previous);
          }}
          onConfirm={() => leaveBattle(battleExit, battleExit.action)}
        />
      )}

      {/* Victory / Defeat Modal */}
      {screen === 'gameover' && hud?.summary && (
        <GameOverModal
          squad={<SquadReport allies={stateRef.current?.allies ?? []} final />}
          summary={hud.summary}
          bestScore={codex.bestScore}
          saveNotice={saveNotice}
          onPlayAgain={() => leaveBattle('gameover', 'restart')}
          onTitle={() => leaveBattle('gameover', 'title')}
        />
      )}

      {/* Codex Modal */}
      {codexOpen && <CodexModal codex={codex} saveNotice={saveNotice} onClose={() => setCodexOpen(false)} />}
      {screen === 'title' && !codexOpen && saveNotice && (
        <div className="absolute inset-x-4 bottom-4 z-40 mx-auto max-w-md">{saveNotice}</div>
      )}
    </main>
  );
}
