import { DifficultyId, HeroId, PersistentCodex, RunSummarySnapshot } from '../engine/types';

const STORAGE_KEY = 'jiange_bahuang_codex_v1';

const DEFAULT_CODEX: PersistentCodex = {
  unlockedHeroes: ['guanping', 'zhaotong', 'jiangwei'],
  slainBeasts: [],
  forgedArtifacts: [],
  bestWave: 0,
  victories: 0,
  fastestVictorySec: null,
  clearedDifficulties: [],
  bestScore: 0,
};

export function loadCodex(): PersistentCodex {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CODEX, unlockedHeroes: [...DEFAULT_CODEX.unlockedHeroes] };
    const parsed = JSON.parse(raw) as Partial<PersistentCodex>;
    return {
      unlockedHeroes: Array.isArray(parsed.unlockedHeroes)
        ? Array.from(new Set([...DEFAULT_CODEX.unlockedHeroes, ...parsed.unlockedHeroes]))
        : [...DEFAULT_CODEX.unlockedHeroes],
      slainBeasts: Array.isArray(parsed.slainBeasts) ? parsed.slainBeasts : [],
      forgedArtifacts: Array.isArray(parsed.forgedArtifacts) ? parsed.forgedArtifacts : [],
      bestWave: typeof parsed.bestWave === 'number' ? parsed.bestWave : 0,
      victories: typeof parsed.victories === 'number' ? parsed.victories : 0,
      fastestVictorySec: typeof parsed.fastestVictorySec === 'number' ? parsed.fastestVictorySec : null,
      clearedDifficulties: Array.isArray(parsed.clearedDifficulties) ? parsed.clearedDifficulties : [],
      bestScore: typeof parsed.bestScore === 'number' ? parsed.bestScore : 0,
    };
  } catch {
    return { ...DEFAULT_CODEX, unlockedHeroes: [...DEFAULT_CODEX.unlockedHeroes] };
  }
}

export function saveCodex(codex: PersistentCodex): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(codex));
  } catch {
    // Ignore private-mode storage failures
  }
}

export function unlockHeroInCodex(heroId: HeroId): PersistentCodex {
  const codex = loadCodex();
  if (!codex.unlockedHeroes.includes(heroId)) {
    codex.unlockedHeroes.push(heroId);
    saveCodex(codex);
  }
  return codex;
}

export function recordRunInCodex(
  summary: RunSummarySnapshot,
  extraBeasts: string[],
  extraArtifacts: string[],
): PersistentCodex {
  const codex = loadCodex();
  codex.bestWave = Math.max(codex.bestWave, summary.waveReached);
  codex.bestScore = Math.max(codex.bestScore, summary.score);
  codex.slainBeasts = Array.from(new Set([...codex.slainBeasts, ...extraBeasts]));
  codex.forgedArtifacts = Array.from(new Set([...codex.forgedArtifacts, ...extraArtifacts]));

  if (summary.outcome === 'victory') {
    codex.victories++;
    if (codex.fastestVictorySec === null || summary.elapsedSeconds < codex.fastestVictorySec) {
      codex.fastestVictorySec = summary.elapsedSeconds;
    }
    if (!codex.clearedDifficulties.includes(summary.difficulty as DifficultyId)) {
      codex.clearedDifficulties.push(summary.difficulty);
    }
    // Unlock hidden heroes on first victory!
    if (!codex.unlockedHeroes.includes('fazheng')) codex.unlockedHeroes.push('fazheng');
    if (!codex.unlockedHeroes.includes('zhaoyun')) codex.unlockedHeroes.push('zhaoyun');
  }

  saveCodex(codex);
  return codex;
}
