/**
 * Score from 0 to 100.
 *
 * Start at 100. Every issue costs points by level, but each check
 * (for example "title-length") can cost at most a fixed maximum, so one
 * recurring problem on 200 pages cannot decide the score on its own.
 * Info items cost nothing. Lighthouse results do not affect the score.
 */
export const WEIGHTS = {
  error: { perIssue: 5, maxPerCheck: 15 },
  warning: { perIssue: 2, maxPerCheck: 6 },
  info: { perIssue: 0, maxPerCheck: 0 },
};

/**
 * @param {import('./checks/registry.js').Issue[]} issues  All page and site issues.
 * @returns {{ score: number, deductions: Array<{ check: string, level: string, count: number, points: number }> }}
 */
export function computeScore(issues) {
  /** @type {Map<string, { check: string, level: 'error' | 'warning' | 'info', count: number }>} */
  const byCheck = new Map();
  for (const i of issues) {
    const entry = byCheck.get(i.check) ?? { check: i.check, level: i.level, count: 0 };
    entry.count++;
    byCheck.set(i.check, entry);
  }
  const deductions = [...byCheck.values()]
    .map((e) => {
      const w = WEIGHTS[e.level];
      return { ...e, points: Math.min(w.maxPerCheck, w.perIssue * e.count) };
    })
    .filter((d) => d.points > 0)
    .sort((a, b) => b.points - a.points || a.check.localeCompare(b.check));
  const total = deductions.reduce((sum, d) => sum + d.points, 0);
  return { score: Math.max(0, Math.min(100, 100 - total)), deductions };
}
