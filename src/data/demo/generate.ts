import type {
  FinalEntry,
  Heat,
  HeatEntry,
  PilotId,
  RaceId,
  RaceResults,
} from '@/domain';

/**
 * Geração DETERMINÍSTICA de voltas para os dados de demonstração.
 *
 * Só a ordem de chegada de cada etapa é escrita à mão (ver seed.ts). Os tempos
 * de volta são gerados a partir de uma semente fixa e construídos de modo que:
 *  - a soma das voltas de cada piloto é o seu tempo total;
 *  - o tempo total cresce com a posição de chegada;
 *  - a melhor volta é sempre derivada das voltas (nunca armazenada à parte).
 * Assim, qualquer tela que leia estes dados enxerga os mesmos números.
 */

/** PRNG mulberry32: pequeno, rápido e reprodutível. */
export function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rng: () => number): number {
  const u = Math.max(rng(), 1e-9);
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function clippedNoise(rng: () => number, sigma: number, clip: number): number {
  return Math.max(-clip, Math.min(clip, gaussian(rng) * sigma));
}

/** Distribui `totalMs` em `count` voltas com variação realista (soma exata). */
function lapsSummingTo(
  rng: () => number,
  count: number,
  totalMs: number,
): number[] {
  const weights = Array.from({ length: count }, (_, i) => {
    const startPenalty = i === 0 ? 0.05 : 0;
    return 1 + startPenalty + clippedNoise(rng, 0.014, 0.04);
  });
  const sum = weights.reduce((a, b) => a + b, 0);
  const laps = weights.map((w) => Math.round((w / sum) * totalMs));
  const drift = totalMs - laps.reduce((a, b) => a + b, 0);
  laps[laps.length - 1] = (laps[laps.length - 1] ?? 0) + drift;
  return laps;
}

export interface RaceGenerationSpec {
  raceId: RaceId;
  seed: number;
  /** Tempo médio de volta do vencedor, em ms. */
  baseLapMs: number;
  finalLaps: number;
  /** Ordem de chegada, do 1º ao último. Abandonos ficam por último. */
  order: readonly PilotId[];
  /** Pilotos que abandonaram e em que volta. */
  dnf?: Readonly<Record<PilotId, number>>;
  heatCount: number;
  fastestLapPilotId?: PilotId;
}

function heatLapRanges(totalLaps: number, heatCount: number) {
  const lapsPerHeat = Math.floor(totalLaps / heatCount);
  const extraLaps = totalLaps % heatCount;
  let firstLap = 1;

  return Array.from({ length: heatCount }, (_, index) => {
    const lapCount = lapsPerHeat + (index < extraLaps ? 1 : 0);
    const range = { firstLap, lastLap: firstLap + lapCount - 1 };
    firstLap += lapCount;
    return range;
  });
}

function ensureFastestLapInFinalHeat(
  entries: readonly FinalEntry[],
  pilotId: PilotId,
  firstLap: number,
  lastLap: number,
): FinalEntry[] {
  const target = entries.find((entry) => entry.pilotId === pilotId);
  if (!target) throw new Error(`Unknown fastest-lap pilot: ${pilotId}`);

  const opponents = entries.filter((entry) => entry.pilotId !== pilotId);
  const fastestOpponent = Math.min(...opponents.flatMap((entry) => entry.lapTimesMs));
  const segmentStart = firstLap - 1;
  const segmentEnd = Math.min(lastLap, target.lapTimesMs.length);
  const segment = target.lapTimesMs.slice(segmentStart, segmentEnd);
  if (segment.length < 2) return [...entries];

  const segmentBest = Math.min(...segment);
  if (segmentBest < fastestOpponent) return [...entries];

  const segmentWorst = Math.max(...segment);
  const bestIndex = segmentStart + segment.indexOf(segmentBest);
  const worstIndex = segmentStart + segment.lastIndexOf(segmentWorst);
  const improvedTime = fastestOpponent - 1;
  const adjustment = segmentBest - improvedTime;
  const lapTimesMs = [...target.lapTimesMs];
  lapTimesMs[bestIndex] = improvedTime;
  lapTimesMs[worstIndex] = (lapTimesMs[worstIndex] ?? 0) + adjustment;

  return entries.map((entry) => (entry.pilotId === pilotId ? { ...entry, lapTimesMs } : entry));
}

export function generateRaceResults(spec: RaceGenerationSpec): RaceResults {
  const rng = createRng(spec.seed);
  const dnf = spec.dnf ?? {};
  const ranges = heatLapRanges(spec.finalLaps, spec.heatCount);

  // Prova final -------------------------------------------------------------
  const leaderTotal = Math.round(spec.baseLapMs * spec.finalLaps);
  let gap = 0;
  let final: FinalEntry[] = spec.order.map((pilotId, index) => {
    const abandonedAfter = dnf[pilotId];
    if (abandonedAfter !== undefined) {
      const mean = spec.baseLapMs * (1 + 0.012 * index);
      return {
        pilotId,
        position: index + 1,
        status: 'dnf',
        lapTimesMs: lapsSummingTo(rng, abandonedAfter, Math.round(mean * abandonedAfter)),
      };
    }
    if (index > 0) gap += Math.round((0.4 + rng() * 3.4) * 1000);
    return {
      pilotId,
      position: index + 1,
      status: 'finished',
      lapTimesMs: lapsSummingTo(rng, spec.finalLaps, leaderTotal + gap),
    };
  });
  const finalHeat = ranges.at(-1);
  if (spec.fastestLapPilotId && finalHeat) {
    final = ensureFastestLapInFinalHeat(final, spec.fastestLapPilotId, finalHeat.firstLap, finalHeat.lastLap);
  }

  // Baterias são trechos consecutivos da mesma prova; juntas cobrem suas voltas.
  const finalByPilot = new Map(final.map((entry) => [entry.pilotId, entry]));
  const heats: Heat[] = ranges.map(({ firstLap, lastLap }, h) => {
    const entries: Omit<HeatEntry, 'position'>[] = final.map((entry) => ({
      pilotId: entry.pilotId,
      lapTimesMs: entry.lapTimesMs.slice(firstLap - 1, lastLap),
    }));
    const ranked = [...entries].sort(
      (a, b) => {
        const aFinal = finalByPilot.get(a.pilotId)!;
        const bFinal = finalByPilot.get(b.pilotId)!;
        const aLaps = Math.min(aFinal.lapTimesMs.length, lastLap);
        const bLaps = Math.min(bFinal.lapTimesMs.length, lastLap);
        const aTime = sum(aFinal.lapTimesMs.slice(0, lastLap));
        const bTime = sum(bFinal.lapTimesMs.slice(0, lastLap));
        return bLaps - aLaps || aTime - bTime;
      },
    );
    return {
      index: h + 1,
      firstLap,
      lastLap,
      entries: ranked.map((entry, i) => ({ ...entry, position: i + 1 })),
    };
  });

  return { raceId: spec.raceId, final, heats };
}

function sum(values: readonly number[]): number {
  return values.reduce((a, b) => a + b, 0);
}
