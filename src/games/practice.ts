/** Wspólny limit bezczynności przy liczeniu czasu praktyki poza ćwiczeniem. */
export const PRACTICE_IDLE_CAP_SECONDS = 30;

/** Sekundy między dwoma dźwiękami, docięte do limitu bezczynności (np. przerwa na telefon). */
export function idleSeconds(from: number, to: number, cap = PRACTICE_IDLE_CAP_SECONDS): number {
  const seconds = Math.max(0, (to - from) / 1000);
  return Math.min(seconds, cap);
}
