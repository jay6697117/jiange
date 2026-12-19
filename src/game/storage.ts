import { DIFFICULTY_CONFIG, HERO_DEFINITIONS } from '../engine/data';
import type { DifficultyId, HeroId, PersistentCodex, RunSummarySnapshot } from '../engine/types';

export const CODEX_STORAGE_KEY = 'jiange_bahuang_codex_v1';

interface RunRecord {
  summary: RunSummarySnapshot;
  beasts: readonly string[];
  artifacts: readonly string[];
}

interface SavedCodex {
  raw: string | null;
  fields: Record<string, unknown>;
  codex: PersistentCodex;
}

export interface CodexSnapshot {
  codex: PersistentCodex;
  saveIssue: 'pending' | 'unreadable' | 'corrupt' | 'conflict' | null;
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry) => typeof entry === 'string') : [];
}

function unique<T>(values: T[]): T[] {
  return [...new Set(values)];
}

function nonnegativeNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

function parseCodex(fields: Record<string, unknown>): PersistentCodex {
  const unlockedHeroes = strings(fields.unlockedHeroes).filter(
    (id): id is HeroId => Object.hasOwn(HERO_DEFINITIONS, id),
  );
  const clearedDifficulties = strings(fields.clearedDifficulties).filter(
    (id): id is DifficultyId => Object.hasOwn(DIFFICULTY_CONFIG, id),
  );

  return {
    unlockedHeroes: unique(['guanping', 'zhaotong', 'jiangwei', ...unlockedHeroes]),
    slainBeasts: unique(strings(fields.slainBeasts)),
    forgedArtifacts: unique(strings(fields.forgedArtifacts)),
    bestWave: nonnegativeNumber(fields.bestWave) ?? 0,
    victories: nonnegativeNumber(fields.victories) ?? 0,
    fastestVictorySec: nonnegativeNumber(fields.fastestVictorySec),
    clearedDifficulties: unique(clearedDifficulties),
    bestScore: nonnegativeNumber(fields.bestScore) ?? 0,
  };
}

function readCodex(storage: Pick<Storage, 'getItem'>): SavedCodex | 'corrupt' | 'unreadable' {
  let raw: string | null;
  try {
    raw = storage.getItem(CODEX_STORAGE_KEY);
  } catch {
    return 'unreadable';
  }
  try {
    const parsed: unknown = raw === null ? {} : JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return 'corrupt';
    const fields = parsed as Record<string, unknown>;
    for (const key of ['unlockedHeroes', 'clearedDifficulties', 'slainBeasts', 'forgedArtifacts']) {
      if (key in fields && !Array.isArray(fields[key])) return 'corrupt';
    }
    for (const key of ['victories', 'bestWave', 'bestScore', 'fastestVictorySec']) {
      if (key === 'fastestVictorySec' && fields[key] === null) continue;
      if (key in fields && nonnegativeNumber(fields[key]) === null) return 'corrupt';
    }
    return { raw, fields, codex: parseCodex(fields) };
  } catch {
    return 'corrupt';
  }
}

function mergeProgress(
  base: PersistentCodex,
  pendingRuns: Iterable<RunRecord>,
  pendingUnlocks: Iterable<HeroId>,
): PersistentCodex {
  const heroes = new Set([...base.unlockedHeroes, ...pendingUnlocks]);
  const beasts = new Set(base.slainBeasts);
  const artifacts = new Set(base.forgedArtifacts);
  const difficulties = new Set(base.clearedDifficulties);
  let { bestWave, bestScore, victories, fastestVictorySec } = base;

  for (const { summary, beasts: runBeasts, artifacts: runArtifacts } of pendingRuns) {
    bestWave = Math.max(bestWave, summary.waveReached);
    bestScore = Math.max(bestScore, summary.score);
    for (const beast of runBeasts) beasts.add(beast);
    for (const artifact of runArtifacts) artifacts.add(artifact);

    if (summary.outcome === 'victory') {
      victories++;
      fastestVictorySec = Math.min(fastestVictorySec ?? Infinity, summary.elapsedSeconds);
      difficulties.add(summary.difficulty);
      heroes.add('fazheng');
      heroes.add('zhaoyun');
    }
  }

  return {
    unlockedHeroes: [...heroes],
    slainBeasts: [...beasts],
    forgedArtifacts: [...artifacts],
    bestWave,
    victories,
    fastestVictorySec,
    clearedDifficulties: [...difficulties],
    bestScore,
  };
}

const browserStorage: Pick<Storage, 'getItem' | 'setItem'> = {
  getItem: (key) => localStorage.getItem(key),
  setItem: (key, value) => localStorage.setItem(key, value),
};

export function createCodexStore(storage = browserStorage) {
  const pendingRuns = new Map<string, RunRecord>();
  const recordedRunIds = new Set<string>();
  const pendingUnlocks = new Set<HeroId>();
  let saved = readCodex(storage);
  let base = typeof saved === 'string' ? parseCodex({}) : saved.codex;
  let conflict = false;

  const hasPending = () => pendingRuns.size > 0 || pendingUnlocks.size > 0;

  function getSnapshot(): CodexSnapshot {
    return {
      codex: mergeProgress(base, pendingRuns.values(), pendingUnlocks),
      saveIssue: typeof saved === 'string' ? saved : conflict ? 'conflict' : hasPending() ? 'pending' : null,
    };
  }

  function refresh(): CodexSnapshot {
    saved = readCodex(storage);
    if (typeof saved !== 'string') base = saved.codex;
    return getSnapshot();
  }

  function retry(): CodexSnapshot {
    conflict = false;
    const snapshot = refresh();
    if (typeof saved === 'string' || !hasPending()) return snapshot;

    try {
      if (storage.getItem(CODEX_STORAGE_KEY) !== saved.raw) {
        conflict = true;
        return refresh();
      }
    } catch {
      saved = 'unreadable';
      return getSnapshot();
    }

    try {
      const fields = { ...saved.fields, ...snapshot.codex };
      const raw = JSON.stringify(fields);
      storage.setItem(CODEX_STORAGE_KEY, raw);
      base = snapshot.codex;
      saved = { raw, fields, codex: base };
      pendingRuns.clear();
      pendingUnlocks.clear();
      return getSnapshot();
    } catch {
      return snapshot;
    }
  }

  return {
    getSnapshot,
    refresh,
    retry,
    recordRun(id: string, record: RunRecord): CodexSnapshot {
      if (recordedRunIds.has(id)) return getSnapshot();
      recordedRunIds.add(id);
      pendingRuns.set(id, { ...record, beasts: [...record.beasts], artifacts: [...record.artifacts] });
      return retry();
    },
    unlockHero(id: HeroId): CodexSnapshot {
      pendingUnlocks.add(id);
      return retry();
    },
  };
}
