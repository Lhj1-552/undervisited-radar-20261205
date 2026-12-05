// Undervisited Radar: rank the Roblox games most likely to pass 100,000 visits
// within 30 days, from a 14-day snapshot. Offline, deterministic, stdlib only.
//
// Method (calibrated on the kit's 12 practice snapshots, which carry the true
// 30-day outcomes):
//  - Each game's daily growth is estimated with a Theil-Sen slope over
//    log(1 + daily visits) on its post-release days, plus the fitted level at
//    the last day. The median pairwise slope is spike-proof: a 1-3 day spike
//    cannot move it, so spiky games are not mistaken for growers.
//  - A game's 30-day gain is projected as fitted level x an empirical
//    slope-dependent multiplier, scaled by staying power (session length).
//    Games launched inside the window get their slope shrunk toward zero in
//    proportion to how little history they have; launches with under 5 days
//    of history get no growth credit at all, because a single day says
//    nothing about whether the growth lasts. A declining game earns a
//    smaller gain multiplier than a flat one, so fading launches are not
//    credited with the full base gain.
//  - A game is listed only when its projected total reaches 100,000 visits.
//  - The platform drift (established games' visits in the last 3 days over
//    the first 3) tells the week type: below 0.92 the week is dead and the
//    answer is empty; a viral week (drift above 1.18) may list up to 10,
//    a normal week up to 9, a quiet week up to 6. Extra picks dilute the
//    score, so quiet weeks stay short.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// --- calibrated constants (see header) ------------------------------------
const GATE = 100_000; // projected total visits needed to list a game
const BASE_MULT = 35; // 30-day gain multiplier at zero log-growth
const SLOPE_EXP = 9.5; // multiplier grows as exp(SLOPE_EXP * slope)
const EMPTY_DRIFT = 0.92; // platform drift below this: dead week, empty list
const VIRAL_DRIFT = 1.18; // drift above this: viral week, list up to 10
const NORMAL_DRIFT = 1.03; // drift above this: normal week, up to 9; else quiet, up to 6
const QUIET_CAP = 6;
const NORMAL_CAP = 9;
const VIRAL_CAP = 10;
const MIN_HISTORY = 5; // post-release days needed before any growth credit
const ELIGIBLE_VISITS = 25_000;

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const n = s.length;
  return n % 2 === 1 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
}

interface Game {
  id: string;
  visits: number;
  favorites: number;
  avg_session_min: number;
  days_since_release: number;
  daily_visits: number[];
}

// Theil-Sen slope of log(1 + daily visits) over the post-release days, and
// the fitted daily level at the most recent day. Returns null when the game
// has no usable history.
function growth(g: Game): { slope: number; level: number; days: number } | null {
  const d = g.daily_visits;
  const len = d.length;
  if (len === 0) return null;
  const start = Math.max(0, len - Math.max(1, Math.floor(g.days_since_release)));
  const pts: Array<[number, number]> = [];
  for (let i = start; i < len; i++) {
    const v = Number.isFinite(d[i]) && d[i] > 0 ? d[i] : 0;
    pts.push([i, Math.log1p(v)]);
  }
  if (pts.length === 0) return null;
  if (pts.length === 1) return { slope: 0, level: d[len - 1], days: 1 };
  const slopes: number[] = [];
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      slopes.push((pts[j][1] - pts[i][1]) / (pts[j][0] - pts[i][0]));
    }
  }
  const slope = median(slopes);
  const intercept = median(pts.map(([x, y]) => y - slope * x));
  const level = Math.expm1(intercept + slope * (len - 1));
  return { slope, level, days: pts.length };
}

// Staying power from the average session length, centred on 12 minutes and
// clamped so one noisy field cannot dominate the projection.
function stayingPower(avgSessionMin: number): number {
  const m = Number.isFinite(avgSessionMin) ? avgSessionMin : 12;
  return Math.min(1.6, Math.max(0.6, 1 + (m - 12) / 12));
}

// Platform drift: established games' (25,000+ visits) daily visits in the
// last 3 days of the window over the first 3. 1 when there is nothing to
// measure, so a degenerate snapshot is treated as an ordinary week.
function platformDrift(games: Game[]): number {
  const big = games.filter((g) => g.visits >= ELIGIBLE_VISITS && g.daily_visits.length > 0);
  if (big.length === 0) return 1;
  let first = 0;
  let last = 0;
  for (const g of big) {
    const d = g.daily_visits;
    const n = Math.min(3, d.length);
    for (let i = 0; i < n; i++) first += d[i] > 0 ? d[i] : 0;
    for (let i = d.length - n; i < d.length; i++) last += d[i] > 0 ? d[i] : 0;
  }
  return first > 0 ? last / first : 1;
}

function rank(snapshot: unknown): string[] {
  if (!snapshot || typeof snapshot !== 'object') return [];
  const gamesRaw = (snapshot as { games?: unknown }).games;
  if (!Array.isArray(gamesRaw)) return [];
  const games: Game[] = [];
  for (const raw of gamesRaw) {
    if (!raw || typeof raw !== 'object') continue;
    const r = raw as Record<string, unknown>;
    if (typeof r.id !== 'string') continue;
    const daily = Array.isArray(r.daily_visits) ? r.daily_visits : [];
    games.push({
      id: r.id,
      visits: typeof r.visits === 'number' && Number.isFinite(r.visits) ? r.visits : 0,
      favorites: typeof r.favorites === 'number' && Number.isFinite(r.favorites) ? r.favorites : 0,
      avg_session_min: typeof r.avg_session_min === 'number' ? r.avg_session_min : 12,
      days_since_release: typeof r.days_since_release === 'number' ? r.days_since_release : 14,
      daily_visits: daily.map((v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0)),
    });
  }

  const drift = platformDrift(games);
  if (drift < EMPTY_DRIFT) return [];

  const cap = drift >= VIRAL_DRIFT ? VIRAL_CAP : drift >= NORMAL_DRIFT ? NORMAL_CAP : QUIET_CAP;

  const scored: Array<{ id: string; projected: number }> = [];
  for (const g of games) {
    if (!(g.visits < ELIGIBLE_VISITS)) continue;
    const gr = growth(g);
    if (gr === null) continue;
    // No growth credit for launches with under a week of history; inside
    // the window, shrink the slope in proportion to the history available.
    let gain = 0;
    if (gr.days >= MIN_HISTORY) {
      const slope = gr.days < 14 ? gr.slope * (gr.days / 14) : gr.slope;
      // No floor at zero: a declining game (negative slope) earns a smaller
      // multiplier than a flat one, so a fading launch with a high level is
      // no longer credited with the full base gain.
      const mult = BASE_MULT * Math.exp(SLOPE_EXP * slope);
      gain = Math.max(0, gr.level) * mult * stayingPower(g.avg_session_min);
    }
    const projected = g.visits + gain;
    if (projected >= GATE) scored.push({ id: g.id, projected });
  }
  // Likeliest first; id breaks ties so the order is fully deterministic.
  scored.sort((a, b) => b.projected - a.projected || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return scored.slice(0, cap).map((s) => s.id);
}

function main(): void {
  let files: string[] = [];
  try {
    files = readdirSync(INPUT_DIR).filter((f) => f.endsWith('.in')).sort();
  } catch {
    return; // no input to answer: exit 0 with nothing written
  }
  if (files.length === 0) return;
  try {
    mkdirSync(OUTPUT_DIR, { recursive: true });
  } catch {
    return;
  }
  for (const file of files) {
    const id = file.slice(0, -3);
    let ranked: string[] = [];
    try {
      const text = readFileSync(join(INPUT_DIR, file), 'utf8');
      const clean = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
      ranked = rank(JSON.parse(clean));
    } catch {
      ranked = [];
    }
    try {
      writeFileSync(join(OUTPUT_DIR, `${id}.out`), `${JSON.stringify({ ranked })}\n`, 'utf8');
    } catch {
      // one unwritable case must not take the others down
    }
  }
}

main();
