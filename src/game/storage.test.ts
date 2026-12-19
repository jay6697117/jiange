import assert from 'node:assert/strict';
import test from 'node:test';
import { createGameState, forgeRecipe } from '../engine/simulation';
import type { RunSummarySnapshot } from '../engine/types';
import { CODEX_STORAGE_KEY, createCodexStore } from './storage';

function storageFixture(raw: string | null = null) {
  return {
    raw,
    denyRead: false,
    denyWrite: false,
    afterRead: null as (() => void) | null,
    getItem(key: string) {
      assert.equal(key, CODEX_STORAGE_KEY);
      if (this.denyRead) throw new Error('Storage read blocked');
      const value = this.raw;
      this.afterRead?.();
      return value;
    },
    setItem(key: string, value: string) {
      assert.equal(key, CODEX_STORAGE_KEY);
      if (this.denyWrite) throw new Error('Storage write blocked');
      this.raw = value;
    },
  };
}

function summary(overrides: Partial<RunSummarySnapshot> = {}): RunSummarySnapshot {
  return {
    kongmingTopDamageSource: null,
    outcome: 'victory',
    heroId: 'guanping',
    heroName: '关平',
    difficulty: 'standard',
    waveReached: 18,
    totalWaves: 18,
    kills: 130,
    bossesSlain: 3,
    elapsedSeconds: 400,
    kongmingHpPct: 20,
    score: 20_000,
    artifactsForged: 1,
    beastsTamed: 1,
    ...overrides,
  };
}

test('missing v1 saves use isolated defaults', () => {
  const storage = storageFixture();
  const store = createCodexStore(storage);
  const { codex } = store.getSnapshot();
  codex.forgedArtifacts.push('demon_god_set');
  codex.slainBeasts.push('白虎');
  codex.clearedDifficulties.push('hell');
  codex.unlockedHeroes.push('zhaoyun');

  for (const snapshot of [store.getSnapshot(), createCodexStore(storage).getSnapshot()]) {
    assert.equal(snapshot.saveIssue, null);
    assert.deepEqual(snapshot.codex, {
      unlockedHeroes: ['guanping', 'zhaotong', 'jiangwei'],
      slainBeasts: [],
      forgedArtifacts: [],
      bestWave: 0,
      victories: 0,
      fastestVictorySec: null,
      clearedDifficulties: [],
      bestScore: 0,
    });
  }
});

test('v1 fields survive mixed legacy arrays and an ensuing save', () => {
  const storage = storageFixture(JSON.stringify({
    unlockedHeroes: ['fazheng', 'constructor', 8],
    slainBeasts: ['白虎', false],
    forgedArtifacts: ['armor_piercer', null, 'unknown_future_artifact', {}, 'armor_piercer'],
    bestWave: 18,
    victories: 3,
    fastestVictorySec: 317,
    clearedDifficulties: ['hell', 'unknown', false],
    bestScore: 55_000,
    futureField: { retained: true },
  }));
  const store = createCodexStore(storage);
  store.unlockHero('zhaoyun');

  assert.deepEqual(createCodexStore(storage).getSnapshot().codex, {
    unlockedHeroes: ['guanping', 'zhaotong', 'jiangwei', 'fazheng', 'zhaoyun'],
    slainBeasts: ['白虎'],
    forgedArtifacts: ['armor_piercer', 'unknown_future_artifact'],
    bestWave: 18,
    victories: 3,
    fastestVictorySec: 317,
    clearedDifficulties: ['hell'],
    bestScore: 55_000,
  });
  assert.deepEqual(JSON.parse(storage.raw!).futureField, { retained: true });
});

test('failed writes queue two unlocked heroes and distinct victories across stale retry callbacks', () => {
  const storage = storageFixture(JSON.stringify({ victories: 4, forgedArtifacts: ['demon_god_set'] }));
  const store = createCodexStore(storage);
  storage.denyWrite = true;
  const previousRaw = storage.raw;
  const retryFirst = store.retry;

  assert.equal(store.unlockHero('zhaoyun').saveIssue, 'pending');
  assert.equal(store.unlockHero('fazheng').saveIssue, 'pending');
  store.recordRun('first', { summary: summary(), beasts: ['白虎'], artifacts: ['armor_piercer'] });
  const retrySecond = store.retry;
  const latest = store.recordRun('second', {
    summary: summary({ difficulty: 'hell', elapsedSeconds: 300, score: 25_000 }),
    beasts: ['玄武'],
    artifacts: ['qinggang_sword'],
  });
  store.recordRun('first', { summary: summary({ score: 999_999 }), beasts: [], artifacts: [] });

  assert.equal(latest.saveIssue, 'pending');
  assert.deepEqual(latest.codex.unlockedHeroes.slice(-2), ['zhaoyun', 'fazheng']);
  assert.equal(latest.codex.victories, 6);
  assert.deepEqual(latest.codex.forgedArtifacts, ['demon_god_set', 'armor_piercer', 'qinggang_sword']);
  assert.equal(storage.raw, previousRaw);

  storage.denyWrite = false;
  assert.equal(retryFirst().saveIssue, null);
  assert.equal(retrySecond().saveIssue, null);
  assert.equal(retryFirst().saveIssue, null);
  assert.deepEqual(createCodexStore(storage).getSnapshot(), { codex: latest.codex, saveIssue: null });
});

test('bad or unreadable storage remains untouched and restored data joins pending progress', () => {
  for (const badRaw of ['{broken', '{"victories":"bad"}', '{"unlockedHeroes":false}', 'null', '[]', '18', '"bad"']) {
    const storage = storageFixture(badRaw);
    const store = createCodexStore(storage);
    assert.equal(store.getSnapshot().saveIssue, 'corrupt');
    const result = store.recordRun('win', {
      summary: summary(),
      beasts: [],
      artifacts: ['armor_piercer'],
    });
    assert.equal(result.saveIssue, 'corrupt');
    assert.deepEqual(result.codex.unlockedHeroes.slice(-2), ['fazheng', 'zhaoyun']);
    assert.equal(storage.raw, badRaw);

    storage.raw = JSON.stringify({ victories: 10, bestScore: 300_000, forgedArtifacts: ['qinggang_sword'] });
    storage.denyRead = true;
    assert.equal(store.retry().saveIssue, 'unreadable');
    assert.equal(JSON.parse(storage.raw).victories, 10);
    storage.denyRead = false;

    assert.equal(store.retry().saveIssue, null);
    const reloaded = createCodexStore(storage).getSnapshot().codex;
    assert.deepEqual(reloaded.forgedArtifacts, ['qinggang_sword', 'armor_piercer']);
    assert.equal(reloaded.victories, 11);
    assert.equal(reloaded.bestScore, 300_000);
    assert.deepEqual(reloaded.unlockedHeroes.slice(-2), ['fazheng', 'zhaoyun']);
  }
});

test('a write from another tab during save survives and the next retry merges it', () => {
  const storage = storageFixture(JSON.stringify({ victories: 1 }));
  const store = createCodexStore(storage);
  const external = JSON.stringify({ victories: 5, forgedArtifacts: ['demon_god_set'] });
  storage.afterRead = () => {
    storage.afterRead = null;
    storage.raw = external;
  };
  const blocked = store.recordRun('win', {
    summary: summary(),
    beasts: [],
    artifacts: ['armor_piercer'],
  });

  assert.equal(blocked.saveIssue, 'conflict');
  assert.equal(blocked.codex.victories, 6);
  assert.equal(storage.raw, external);
  assert.equal(store.retry().saveIssue, null);
  const reloaded = createCodexStore(storage).getSnapshot().codex;
  assert.equal(reloaded.victories, 6);
  assert.deepEqual(reloaded.forgedArtifacts, ['demon_god_set', 'armor_piercer']);
});

test('a defeat records successful recipe outputs and leaves wins and score semantics intact', () => {
  const state = createGameState({ heroId: 'guanping', difficulty: 'standard', seed: 3, bonusGift: false });
  assert.equal(forgeRecipe(state, 'rec_armor_piercer').ok, false);
  assert.deepEqual(state.forgedItemIds, []);
  state.hero.bags[0][1] = 'steel_blade';
  assert.equal(forgeRecipe(state, 'rec_armor_piercer').ok, true);
  assert.equal(state.artifactsForged, 1);
  assert.deepEqual(state.forgedItemIds, ['armor_piercer']);

  const storage = storageFixture();
  createCodexStore(storage).recordRun('loss', {
    summary: summary({ outcome: 'defeat', waveReached: 2, score: 1800 }),
    beasts: [],
    artifacts: state.forgedItemIds,
  });
  const { codex } = createCodexStore(storage).getSnapshot();
  assert.deepEqual(codex.forgedArtifacts, ['armor_piercer']);
  assert.equal(codex.bestWave, 2);
  assert.equal(codex.bestScore, 1800);
  assert.equal(codex.victories, 0);
  assert.deepEqual(codex.unlockedHeroes, ['guanping', 'zhaotong', 'jiangwei']);
});

test('lost read access at recheck is surfaced without overwriting progress', () => {
  const storage = storageFixture('{"victories":4}');
  const store = createCodexStore(storage);
  storage.afterRead = () => { storage.denyRead = true; storage.afterRead = null; };
  const snap = store.recordRun('first', { summary: summary(), artifacts: [], beasts: [] });
  assert.equal(snap.saveIssue, 'unreadable');
  assert.equal(snap.codex.victories, 5);
  assert.equal(storage.raw, '{"victories":4}');
  storage.denyRead = false;
  assert.equal(store.retry().saveIssue, null);
  assert.equal(JSON.parse(storage.raw!).victories, 5);
});
