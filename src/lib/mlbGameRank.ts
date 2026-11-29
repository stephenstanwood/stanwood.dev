import {
  esc,
  escUrl,
  type Competitor,
  type Status,
  type Competition,
  type Game,
  rankPreGames,
  getBroadcasts,
  broadcastBadgeRow,
  watchScoreBase,
  progressMultiplier,
  teamAbbr,
  teamMascot,
  isLive,
  isPostponedLike,
  fitHeroLines,
  formatGameTime,
  initSportsApp,
  parseRecord,
  winPct,
  scoreToPercent,
  parseScore,
  getAwayHome,
  fetchEspnScoreboard,
  TIMEZONE,
} from "./sportsCore";
import { safeGet } from "./localStorage";
import { clamp } from "./math";
import { isoDateInTz } from "./dateFormat";
import { MS_PER_DAY } from "./time";

// ── MLB-specific types ──

interface MLBSituation {
  onFirst?: boolean;
  onSecond?: boolean;
  onThird?: boolean;
  balls?: number;
  strikes?: number;
  outs?: number;
  pitcher?: {
    athlete?: { shortName?: string; displayName?: string };
    summary?: string;
  };
  batter?: {
    athlete?: { shortName?: string; displayName?: string };
    summary?: string;
  };
}

// ── MLB-specific constants ──

const MAX_WATCH_SCORE = 400;
const CLOSENESS_PENALTY = 15;
const EXTRA_INNINGS_MULTIPLIER = 3.5;
const MAX_PROGRESS_MULTIPLIER = 2.5;
const LATE_INNING_THRESHOLD = 7;
const LATE_INNING_BONUS = 1.5;
const RUNNERS_ON_BASE_BONUS = 0.15;

// ── Baseball-specific ranking helpers ──

function gameProgress(status: Status | undefined): number {
  const period = status?.period || 0;
  const detail = status?.type?.detail || "";
  if (period === 0) return 0;
  let halfInnings = (period - 1) * 2;
  // "Bot 5th", "Mid 5th" and "End 5th" all mean the top half is done.
  if (/^(Bot|End|Mid)/i.test(detail)) halfInnings += 1;
  return clamp(halfInnings / 18, 0, 1);
}

function isExtraInnings(status: Status | undefined): boolean {
  return (status?.period || 0) > 9;
}

function isLateInning(status: Status | undefined): boolean {
  return (status?.period || 0) >= LATE_INNING_THRESHOLD;
}

function getRunnersOnBase(situation: MLBSituation | undefined): number {
  if (!situation) return 0;
  let count = 0;
  if (situation.onFirst) count++;
  if (situation.onSecond) count++;
  if (situation.onThird) count++;
  return count;
}

function computeWatchScore(game: Game): number {
  const comp = game.competitions?.[0];
  if (!comp) return 0;

  const base = watchScoreBase(comp, CLOSENESS_PENALTY);
  if (!base) return 0;

  const status = comp.status;
  // Extra innings pin the pace multiplier at its ceiling — a game past the ninth is
  // already maximally watchable, regardless of how deep into extras it is.
  const paceMultiplier = isExtraInnings(status)
    ? EXTRA_INNINGS_MULTIPLIER
    : progressMultiplier(gameProgress(status), MAX_PROGRESS_MULTIPLIER);

  const lateBonus =
    isLateInning(status) && base.scoreDelta <= 2 ? LATE_INNING_BONUS : 1.0;

  const runners = getRunnersOnBase(comp.situation as MLBSituation | undefined);
  const runnerBonus = 1.0 + runners * RUNNERS_ON_BASE_BONUS;

  return (
    base.closenessScore *
    base.qualityMultiplier *
    paceMultiplier *
    lateBonus *
    runnerBonus
  );
}

// ── MLB-specific helpers ──

function formatRecord(comp: Competitor | undefined): string {
  if (!comp) return "";
  const r = parseRecord(comp);
  if (r.wins === 0 && r.losses === 0) return "";
  return `${r.wins}-${r.losses}`;
}

// ── MLB-specific broadcast rendering ──

// ESPN lists MLB.TV under "National" alongside real networks; this drops it.
function realNationalNetworks(competition: Competition): string[] {
  return getBroadcasts(competition).national.filter((n) => n.toUpperCase() !== "MLB.TV");
}

function renderBroadcastBadges(competition: Competition, compact: boolean): string {

  const nationalStyle =
    "display:inline-flex;align-items:center;font-family:Inter,sans-serif;font-size:9px;font-weight:700;letter-spacing:0.03em;padding:2px 6px;border-radius:3px;white-space:nowrap;line-height:1;text-transform:uppercase;background:rgba(251,191,36,0.15);color:#fbbf24;border:1px solid rgba(251,191,36,0.3);";
  const mlbTvStyle =
    "display:inline-flex;align-items:center;font-family:Inter,sans-serif;font-size:9px;font-weight:600;letter-spacing:0.03em;padding:2px 5px;border-radius:3px;white-space:nowrap;line-height:1;background:rgba(255,255,255,0.06);color:rgba(255,255,255,0.35);border:1px solid rgba(255,255,255,0.1);";

  // Prefer a real network if one is also present.
  const realNational = realNationalNetworks(competition)[0];

  const badge = realNational
    ? `<span style="${nationalStyle}">${esc(realNational)}</span>`
    : `<span style="${mlbTvStyle}">MLB.TV</span>`;

  return broadcastBadgeRow(badge, compact);
}

// ── Baseball-specific rendering ──

function renderDiamond(situation: MLBSituation | undefined): string {
  if (!situation) return "";

  const baseColor = (occupied: boolean) =>
    occupied ? "#fbbf24" : "rgba(255,255,255,0.12)";
  const glowFilter = (occupied: boolean) =>
    occupied ? 'filter="url(#baseGlow)"' : "";

  return `
    <svg width="48" height="48" viewBox="0 0 48 48" style="flex-shrink:0;" role="img" aria-label="Bases: ${[situation.onFirst && "1st", situation.onSecond && "2nd", situation.onThird && "3rd"].filter(Boolean).join(", ") || "empty"}">
      <defs>
        <filter id="baseGlow">
          <feDropShadow dx="0" dy="0" stdDeviation="2" flood-color="#fbbf24" flood-opacity="0.7"/>
        </filter>
      </defs>
      <path d="M24 6 L42 24 L24 42 L6 24 Z" fill="none" stroke="rgba(255,255,255,0.15)" stroke-width="1.5"/>
      <rect x="21" y="39" width="6" height="4" rx="1" fill="rgba(255,255,255,0.2)"/>
      <rect x="37" y="20" width="8" height="8" rx="2" fill="${baseColor(!!situation.onFirst)}" ${glowFilter(!!situation.onFirst)}/>
      <rect x="20" y="2" width="8" height="8" rx="2" fill="${baseColor(!!situation.onSecond)}" ${glowFilter(!!situation.onSecond)}/>
      <rect x="3" y="20" width="8" height="8" rx="2" fill="${baseColor(!!situation.onThird)}" ${glowFilter(!!situation.onThird)}/>
    </svg>
  `;
}

function renderCount(situation: MLBSituation | undefined): string {
  if (!situation) return "";

  const balls = situation.balls ?? 0;
  const strikes = situation.strikes ?? 0;
  const outs = situation.outs ?? 0;

  function dots(count: number, max: number, activeColor: string) {
    return Array.from({ length: max }, (_, i) => {
      const active = i < count;
      return `<div style="width:8px;height:8px;border-radius:50%;background:${active ? activeColor : "rgba(255,255,255,0.1)"};${active ? `box-shadow:0 0 4px ${activeColor};` : ""}"></div>`;
    }).join("");
  }

  return `
    <div style="display:flex;flex-direction:column;gap:4px;font-family:Orbitron,monospace;font-size:10px;">
      <div style="display:flex;align-items:center;gap:6px;">
        <span style="color:rgba(255,255,255,0.3);width:10px;">B</span>
        <div style="display:flex;gap:3px;">${dots(balls, 4, "#22c55e")}</div>
      </div>
      <div style="display:flex;align-items:center;gap:6px;">
        <span style="color:rgba(255,255,255,0.3);width:10px;">S</span>
        <div style="display:flex;gap:3px;">${dots(strikes, 3, "#dc2626")}</div>
      </div>
      <div style="display:flex;align-items:center;gap:6px;">
        <span style="color:rgba(255,255,255,0.3);width:10px;">O</span>
        <div style="display:flex;gap:3px;">${dots(outs, 3, "#fbbf24")}</div>
      </div>
    </div>
  `;
}

type MLBAthleteSlot = MLBSituation["pitcher"];

function renderMatchupSide(label: string, slot: MLBAthleteSlot): string {
  const name = slot?.athlete?.shortName || slot?.athlete?.displayName || "";
  if (!name) return "";
  const summary = slot?.summary || "";
  return `
        <div>
          <span style="color:rgba(255,255,255,0.3);font-family:Orbitron,monospace;font-size:9px;letter-spacing:0.1em;">${label}</span>
          <span style="color:rgba(255,255,255,0.7);margin-left:4px;">${esc(name)}</span>
          ${summary ? `<span style="color:rgba(255,255,255,0.35);margin-left:4px;font-size:10px;">${esc(summary)}</span>` : ""}
        </div>
      `;
}

function renderMatchup(situation: MLBSituation | undefined): string {
  if (!situation) return "";
  const pitcherHtml = renderMatchupSide("P", situation.pitcher);
  const batterHtml = renderMatchupSide("AB", situation.batter);
  if (!pitcherHtml && !batterHtml) return "";

  return `
    <div style="display:flex;gap:16px;font-size:11px;margin-top:6px;justify-content:center;flex-wrap:wrap;">
      ${pitcherHtml}
      ${batterHtml}
    </div>
  `;
}

function renderRHE(away: Competitor, home: Competitor): string {
  const headerStyle =
    "font-family:Orbitron,monospace;font-size:9px;text-align:center;padding:2px 8px;color:rgba(255,255,255,0.35);letter-spacing:0.15em;";
  const valueStyle =
    "font-family:Orbitron,monospace;font-size:11px;text-align:center;padding:2px 8px;color:#fbbf24;";
  const teamStyle =
    "font-family:Orbitron,monospace;font-size:10px;text-align:left;padding:2px 12px 2px 0;color:rgba(255,255,255,0.5);";

  const teamRow = (team: Competitor) => `
        <tr>
          <td style="${teamStyle}">${teamAbbr(team)}</td>
          ${[team?.score, team?.hits, team?.errors]
            .map((value) => `<td style="${valueStyle}">${esc(String(value ?? "0"))}</td>`)
            .join("")}
        </tr>`;

  return `
    <div style="margin-top:12px;display:flex;justify-content:center;">
      <table style="border-collapse:collapse;">
        <tr>
          <td style="${headerStyle}"></td>
          <td style="${headerStyle}">R</td>
          <td style="${headerStyle}">H</td>
          <td style="${headerStyle}">E</td>
        </tr>${teamRow(away)}${teamRow(home)}
      </table>
    </div>
  `;
}

// ── Rendering helpers ──

// Gold for the leader, dim for the trailer, neutral when tied or no score yet.
// Matches both hero and row styles — `glowBlur` controls the text-shadow size.
// CLEANUP-FLAG: this and scoreColorStyle in nbaNow.ts share a win/loss/neutral
// shape but use entirely different palettes (gold vs green) and signatures;
// unifying them would mean passing three colors in, which isn't obviously better.
function scoreColorStyle(myScore: number, theirScore: number, showScores: boolean, glowBlur: number): string {
  if (!showScores) return "color:#e5e7eb;";
  if (myScore > theirScore) return `color:#fbbf24;text-shadow:0 0 ${glowBlur}px rgba(251,191,36,0.4);`;
  if (myScore < theirScore) return "color:rgba(255,255,255,0.3);";
  return "color:#e5e7eb;";
}

function statusLabel(status: Status | undefined): string {
  const period = status?.period || 0;
  const state = status?.type?.state || "";
  const detail = status?.type?.shortDetail || status?.type?.detail || "";
  const desc = status?.type?.description || "";
  if (state === "post" || desc === "Final") {
    if (period > 9) return `FINAL/${period}`;
    return "FINAL";
  }
  if (state === "pre" || period === 0) return "";
  return detail;
}

function formatFirstPitch(game: Game, zoneLabel: string): string {
  if (game.competitions?.[0]?.timeValid === false) return "Time TBD";
  return formatGameTime(game.date!, true) + " " + zoneLabel;
}

/** National broadcaster for the hero card, falling back to the streaming default. */
function heroNetwork(comp: Competition): string {
  const { national } = getBroadcasts(comp);
  return national.length > 0 ? national[0] : "MLB.TV";
}

function renderHeroLogo(competitor: Competitor): string {
  const logo = escUrl(competitor?.team?.logo || "");
  if (!logo) return "";
  return `<img src="${logo}" alt="${teamMascot(competitor)}" width="96" height="96" style="object-fit:contain;opacity:0.9;" />`;
}

/** "SF 81-60 · LAD 90-51" hero line, or nothing until both records exist. */
function renderRecordsLine(away: Competitor, home: Competitor): string {
  const awayRec = formatRecord(away);
  const homeRec = formatRecord(home);
  if (!awayRec || !homeRec) return "";
  return `<div class="hero-line" style="font-family:Orbitron,monospace;font-size:11px;letter-spacing:0.15em;color:rgba(255,255,255,0.35);margin-top:8px;">${teamAbbr(away)} ${awayRec} &middot; ${teamAbbr(home)} ${homeRec}</div>`;
}

function renderHeroCard(game: Game): string {
  const comp = game.competitions?.[0];
  const status = comp?.status;
  const live = isLive(status);
  const watchScore = computeWatchScore(game);
  const situation = comp?.situation as MLBSituation | undefined;

  const { away, home } = getAwayHome(comp?.competitors || []);
  const barPct = scoreToPercent(watchScore, MAX_WATCH_SCORE);

  const awayScore = parseScore(away?.score);
  const homeScore = parseScore(home?.score);
  const state = status?.type?.state;
  const hasScores = state && state !== "pre";

  const network = heroNetwork(comp!);

  const awayScoreColor = scoreColorStyle(awayScore, homeScore, !!hasScores, 10);
  const homeScoreColor = scoreColorStyle(homeScore, awayScore, !!hasScores, 10);

  return `
    <div class="hero-card p-5" data-away="${teamAbbr(away)}" data-home="${teamAbbr(home)}">
      <div class="hero-sentence">
        <div class="hero-line">the best game</div>
        <div class="hero-line">right now is the</div>
        <div class="hero-line hl-team">${teamMascot(away)}</div>
        <div class="hero-line">versus the</div>
        <div class="hero-line hl-team">${teamMascot(home)}</div>
        <div class="hero-line">on <span class="hl-network">${esc(network)}</span></div>
        ${renderRecordsLine(away, home)}
      </div>

      <div style="display:flex;align-items:center;justify-content:center;gap:28px;margin-top:28px;">
        ${renderHeroLogo(away)}
        ${
          hasScores
            ? `<div class="score-detail" style="flex-direction:column;gap:6px;">
                <span style="${awayScoreColor}">${teamAbbr(away)} ${awayScore}</span>
                <span style="color:rgba(255,255,255,0.15);">\u2014</span>
                <span style="${homeScoreColor}">${teamAbbr(home)} ${homeScore}</span>
              </div>`
            : `<span class="font-score" style="font-size:20px;color:rgba(255,255,255,0.15);font-weight:700;">VS</span>`
        }
        ${renderHeroLogo(home)}
      </div>

      <div style="margin-top:16px;" class="text-center">
        <div class="flex justify-center">
          <div class="status-pill ${live ? "live" : ""}">
            ${live ? '<div class="live-dot"></div>' : ""}
            ${live ? "LIVE &middot; " : ""}${statusLabel(status)}
          </div>
        </div>
      </div>

      ${hasScores ? renderRHE(away, home) : ""}

      ${
        live && situation
          ? `
        <div class="situation-panel">
          <div style="display:flex;align-items:center;gap:16px;justify-content:center;">
            ${renderDiamond(situation)}
            ${renderCount(situation)}
          </div>
          ${renderMatchup(situation)}
        </div>
      `
          : ""
      }

      <div style="display:flex;align-items:center;gap:8px;margin-top:16px;">
        <div style="font-family:Orbitron,monospace;font-size:8px;font-weight:600;letter-spacing:0.15em;color:rgba(255,255,255,0.25);flex-shrink:0;">WATCHABILITY</div>
        <div class="watch-bar-track" style="flex:1;">
          <div class="watch-bar-fill" style="width: ${barPct}%;"></div>
        </div>
        <div style="font-family:Orbitron,monospace;font-size:10px;font-weight:700;color:#fbbf24;text-shadow:0 0 8px rgba(251,191,36,0.3);flex-shrink:0;min-width:30px;text-align:right;">${barPct}%</div>
      </div>
    </div>
  `;
}

// CLEANUP-FLAG: renderGameRow/renderNoGames here and in nbaNow.ts are the same
// two-team-row and hero-card layouts with different palettes, and MLB additionally
// renders team records. A shared parameterized renderer is possible, but nbaNow.ts
// is mirrored into the external nbanow.app repo (see the nbanow-sync notes), so a
// shared module here would have to be duplicated or vendored there anyway.
const RECORD_STYLE =
  "font-family:Orbitron,monospace;font-size:9px;font-weight:500;letter-spacing:0.05em;color:rgba(255,255,255,0.32);margin-left:6px;";

/** One team's line in a game row; `scoreStyle` null hides the score (pre-game). */
function renderTeamLine(team: Competitor, score: string, scoreStyle: string | null, extraClass: string): string {
  const abbr = teamAbbr(team);
  const logo = escUrl(team?.team?.logo || "");
  const record = formatRecord(team);
  return `<div class="flex items-center justify-between${extraClass}">
          <div class="flex items-center gap-2">
            ${
              logo
                ? `<img src="${logo}" alt="${abbr}" width="16" height="16" style="object-fit:contain;" />`
                : `<div style="width:16px;height:16px;border-radius:50%;background:#d97706;"></div>`
            }
            <span class="font-score text-xs font-semibold tracking-wider" style="color:#e5e7eb;">${abbr}</span>
            ${record ? `<span style="${RECORD_STYLE}">${record}</span>` : ""}
          </div>
          ${scoreStyle !== null ? `<span class="font-score text-sm font-bold tracking-wider" style="${scoreStyle}">${score}</span>` : ""}
        </div>`;
}

function renderGameRow(game: Game, rank: number, isPreGame: boolean, watchPct?: number): string {
  const comp = game.competitions?.[0];
  const status = comp?.status;
  const live = isLive(status);

  const { away, home } = getAwayHome(comp?.competitors || []);

  const awayScore = away?.score ?? "";
  const homeScore = home?.score ?? "";
  const awayNum = parseScore(awayScore);
  const homeNum = parseScore(homeScore);
  const awayAbbrStr = teamAbbr(away);
  const homeAbbrStr = teamAbbr(home);

  const showScores = !isPreGame;
  const statusText = isPreGame ? formatFirstPitch(game, "PT") : statusLabel(status);

  const awayScoreStyle = scoreColorStyle(awayNum, homeNum, showScores, 8);
  const homeScoreStyle = scoreColorStyle(homeNum, awayNum, showScores, 8);

  return `
    <div class="game-row px-3 py-2.5" data-away="${awayAbbrStr}" data-home="${homeAbbrStr}" style="display:flex;align-items:center;gap:12px;">
      <div style="font-family:Orbitron,monospace;font-size:10px;color:rgba(255,255,255,0.3);width:24px;text-align:right;flex-shrink:0;">${rank}</div>
      <div class="flex-1 min-w-0">
        ${renderTeamLine(away, awayScore, showScores ? awayScoreStyle : null, "")}
        ${renderTeamLine(home, homeScore, showScores ? homeScoreStyle : null, " mt-0.5")}
      </div>
      <div class="text-right flex-shrink-0" style="min-width: 70px;">
        <div class="flex items-center justify-end gap-1.5">
          ${live ? '<div class="live-dot" style="width:5px;height:5px;"></div>' : ""}
          <span class="font-score text-xs" style="color:${live ? "#fca5a5" : "rgba(255,255,255,0.5)"};">${statusText}</span>
        </div>
        ${renderBroadcastBadges(comp!, true)}
        ${watchPct != null ? `<div style="display:flex;align-items:center;gap:4px;justify-content:flex-end;margin-top:3px;"><div style="height:2px;width:36px;border-radius:1px;background:rgba(0,0,0,0.3);overflow:hidden;"><div style="height:100%;width:${watchPct}%;border-radius:1px;background:linear-gradient(90deg,#d97706,#fbbf24);"></div></div><span style="font-family:Orbitron,monospace;font-size:8px;font-weight:600;color:#fbbf24;">${watchPct}%</span></div>` : ""}
      </div>
    </div>
  `;
}

function renderNoGames(events: Game[]): string {
  const scheduled = rankPreGames(events);

  if (scheduled.length > 0) {
    const best = scheduled[0].game;
    const comp = best.competitions?.[0];
    const { away, home } = getAwayHome(comp?.competitors || []);
    const time = formatFirstPitch(best, "pacific");
    const network = heroNetwork(comp!);

    return `
      <div class="hero-card p-5">
        <div class="hero-sentence">
          <div class="hero-line">the best game</div>
          <div class="hero-line">today is the</div>
          <div class="hero-line hl-team">${teamMascot(away)}</div>
          <div class="hero-line">versus the</div>
          <div class="hero-line hl-team">${teamMascot(home)}</div>
          <div class="hero-line hl-time">${esc(time)}</div>
          <div class="hero-line">on <span class="hl-network">${esc(network)}</span></div>
          ${renderRecordsLine(away, home)}
        </div>

        <div style="display:flex;align-items:center;justify-content:center;gap:28px;margin-top:28px;">
          ${renderHeroLogo(away)}
          <span class="font-score" style="font-size:20px;color:rgba(255,255,255,0.15);font-weight:700;">VS</span>
          ${renderHeroLogo(home)}
        </div>
      </div>
    `;
  }

  const message = events.length === 0 ? "NO GAMES TODAY" : "NO LIVE GAMES";

  return `
    <div class="hero-card p-8 text-center">
      <div class="font-score text-lg font-bold tracking-widest" style="color: #fbbf24;">${message}</div>
    </div>
  `;
}

function renderHowItWorks(): string {
  const factors = [
    {
      icon: "⚡",
      label: "Closeness",
      desc: "Tight games score higher. Every extra run of margin cuts the score.",
    },
    {
      icon: "⏱",
      label: "Late innings",
      desc: "7th inning on with the game on the line gets a big boost.",
    },
    {
      icon: "🟡",
      label: "Runners on base",
      desc: "More traffic on the bases means more tension — and a higher score.",
    },
    {
      icon: "📈",
      label: "Team quality",
      desc: "Two .550 teams in a tight game beats a blowout between cellar-dwellers.",
    },
    {
      icon: "🔄",
      label: "Extra innings",
      desc: "Any game that goes past the 9th gets a major watchability multiplier.",
    },
  ];

  const factorHtml = factors.map((f) => `
    <div style="display:flex;gap:10px;align-items:flex-start;">
      <span style="font-size:16px;flex-shrink:0;line-height:1.4;">${f.icon}</span>
      <div>
        <span style="font-family:Orbitron,monospace;font-size:10px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:rgba(255,255,255,0.5);">${f.label}</span>
        <span style="font-size:12px;color:rgba(255,255,255,0.3);margin-left:6px;">${f.desc}</span>
      </div>
    </div>
  `).join("");

  return `
    <div style="margin-top:28px;padding:16px 18px;background:rgba(0,0,0,0.2);border:1px solid rgba(255,255,255,0.06);border-radius:10px;">
      <div style="font-family:Orbitron,monospace;font-size:9px;font-weight:700;letter-spacing:0.2em;text-transform:uppercase;color:rgba(251,191,36,0.5);margin-bottom:12px;">How Watchability Is Scored</div>
      <div style="display:flex;flex-direction:column;gap:10px;">
        ${factorHtml}
      </div>
    </div>
  `;
}

function renderSlateOverview(events: Game[], sectionLabel: string): string {
  if (events.length === 0) return "";

  let twoWinningTeams = 0;
  let nationalTV = 0;
  let topQualityScore = -1;
  let topGame: Game | null = null;

  for (const game of events) {
    const comp = game.competitions?.[0];
    if (!comp) continue;
    const competitors = comp.competitors || [];
    if (competitors.length < 2) continue;

    const r1 = parseRecord(competitors[0]);
    const r2 = parseRecord(competitors[1]);
    const wp1 = winPct(r1);
    const wp2 = winPct(r2);
    if (wp1 > 0.5 && wp2 > 0.5) twoWinningTeams++;

    if (realNationalNetworks(comp).length > 0) nationalTV++;

    const qualityScore = (wp1 + wp2) / 2 - Math.abs(wp1 - wp2) * 0.5;
    if (qualityScore > topQualityScore) {
      topQualityScore = qualityScore;
      topGame = game;
    }
  }

  let topMatchupHtml = "";
  if (topGame) {
    const comp = topGame.competitions?.[0];
    const { away, home } = getAwayHome(comp?.competitors || []);
    if (away && home) {
      const awayRec = formatRecord(away);
      const homeRec = formatRecord(home);
      const recs = awayRec && homeRec ? ` <span style="color:rgba(255,255,255,0.32);font-weight:500;">(${awayRec} &middot; ${homeRec})</span>` : "";
      topMatchupHtml = `${teamAbbr(away)} @ ${teamAbbr(home)}${recs}`;
    }
  }

  const cellStyle =
    "background:rgba(0,0,0,0.25);border:1px solid rgba(255,255,255,0.06);border-radius:8px;padding:10px 12px;";
  const labelStyle =
    "font-family:Orbitron,monospace;font-size:8px;font-weight:700;letter-spacing:0.15em;text-transform:uppercase;color:rgba(251,191,36,0.55);margin-bottom:4px;";
  const valueStyle =
    "font-family:Orbitron,monospace;font-size:16px;font-weight:700;color:#fbbf24;line-height:1.1;";
  const subStyle =
    "font-size:10px;color:rgba(255,255,255,0.35);margin-top:2px;line-height:1.3;";

  const slateLabel = sectionLabel.replace(/'s Games$/, "") + "'s Slate";

  return `
    <div class="section-header mt-6 mb-3">${esc(slateLabel)}</div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
      <div style="${cellStyle}">
        <div style="${labelStyle}">Games</div>
        <div style="${valueStyle}">${events.length}</div>
        <div style="${subStyle}">${twoWinningTeams} feature two winning teams</div>
      </div>
      <div style="${cellStyle}">
        <div style="${labelStyle}">National TV</div>
        <div style="${valueStyle}">${nationalTV}</div>
        <div style="${subStyle}">${nationalTV === 0 ? "all on MLB.TV tonight" : `${events.length - nationalTV} on MLB.TV only`}</div>
      </div>
    </div>
    ${topMatchupHtml ? `
      <div style="${cellStyle}margin-top:6px;">
        <div style="${labelStyle}">Top Matchup By Team Quality</div>
        <div style="font-family:Orbitron,monospace;font-size:13px;font-weight:700;color:#fbbf24;line-height:1.2;letter-spacing:0.04em;">${topMatchupHtml}</div>
        <div style="${subStyle}">closest to a balanced .500-plus showdown</div>
      </div>
    ` : ""}
  `;
}

function renderRankedGames(events: Game[], sectionLabel: string): string {
  const preGames = rankPreGames(events);
  if (preGames.length === 0) return "";
  const title = preGames.length === 1 ? sectionLabel : sectionLabel + ", Ranked";
  return `
    <div class="section-header mt-8 mb-3">${title}</div>
    <div class="space-y-1.5">
      ${preGames.map((g, i) => renderGameRow(g.game, i + 1, true)).join("")}
    </div>
  `;
}

function renderFinalScores(events: Game[]): string {
  const finished = events
    .filter((e) => e.competitions?.[0]?.status?.type?.state === "post")
    .map((g) => ({ game: g, score: computeWatchScore(g) }))
    .sort((a, b) => b.score - a.score);
  if (finished.length === 0) return "";
  return `
    <div class="section-header mt-8 mb-3">Final Scores</div>
    <div class="space-y-1.5">
      ${finished.map((g, i) => renderGameRow(g.game, i + 1, false, scoreToPercent(g.score, MAX_WATCH_SCORE))).join("")}
    </div>
  `;
}

function render(allEvents: Game[]): void {
  const content = document.getElementById("content");
  if (!content) return;

  // Postponed/canceled/suspended games sit in ESPN's "post" state with 0–0
  // scores; drop them up front so they never render as a phantom 0–0 "Final"
  // (or inflate the slate counts below).
  const events = allEvents.filter((e) => !isPostponedLike(e));

  const liveGames = events.filter((e) => isLive(e.competitions?.[0]?.status));
  const dayLabel = "Today's Games";

  if (liveGames.length === 0) {
    content.innerHTML =
      renderNoGames(events) +
      renderSlateOverview(events, dayLabel) +
      renderFinalScores(events) +
      renderRankedGames(events, dayLabel) +
      renderHowItWorks();
    highlightFavorites();
    document.fonts.ready.then(fitHeroLines);
    return;
  }

  const ranked = liveGames
    .map((g) => ({ game: g, score: computeWatchScore(g) }))
    .sort((a, b) => b.score - a.score);

  const best = ranked[0];
  const others = ranked.slice(1);
  let html = renderHeroCard(best.game);

  if (others.length > 0) {
    html += `
      <div class="section-header mt-6 mb-3">Also Live, Ranked by Watchability</div>
      <div class="space-y-1.5">
        ${others.map((o, i) => renderGameRow(o.game, i + 2, false, scoreToPercent(o.score, MAX_WATCH_SCORE))).join("")}
      </div>
    `;
  }

  html += renderSlateOverview(events, dayLabel);
  html += renderRankedGames(events, "Coming Up");
  html += renderFinalScores(events);
  html += renderHowItWorks();
  content.innerHTML = html;
  highlightFavorites();
  document.fonts.ready.then(fitHeroLines);
}

// ── Favorite teams highlight ──

function highlightFavorites(): void {
  const favs = safeGet<string[]>("mlb-fav-teams") ?? [];
  document.querySelectorAll<HTMLElement>("[data-home][data-away]").forEach((el) => {
    const home = el.getAttribute("data-home") || "";
    const away = el.getAttribute("data-away") || "";
    el.classList.toggle("fav-game", favs.includes(home) || favs.includes(away));
  });
}

// ── Scoreboard and init ──

export async function fetchMlbSlate(now: Date): Promise<{ events: Game[] }> {
  const day = isoDateInTz(now, TIMEZONE);
  const nextDay = new Date(Date.parse(day + "T00:00:00Z") + MS_PER_DAY).toISOString().slice(0, 10);

  // ESPN can list a late Pacific start on the following scoreboard date.
  const [today, tomorrow] = await Promise.all([
    fetchEspnScoreboard<Game>("baseball/mlb", day.replaceAll("-", "")),
    fetchEspnScoreboard<Game>("baseball/mlb", nextDay.replaceAll("-", "")),
  ]);

  const events = [...today.events, ...tomorrow.events].filter((game) => {
    if (!game.date) return false;
    // For a TBD start, ESPN's placeholder carries the scheduled date only.
    const gameDay = game.competitions?.[0]?.timeValid === false
      ? game.date.slice(0, 10)
      : isoDateInTz(game.date, TIMEZONE);
    return gameDay === day;
  });
  return { events };
}

export function init(): void {
  (window as unknown as Record<string, unknown>).__mlbHighlight = highlightFavorites;
  initSportsApp(fetchMlbSlate, render, {
    timeZone: TIMEZONE,
    errorBtnId: "mlb-retry-btn",
    retryBtnStyle: "background:rgba(0,0,0,0.3);color:#fbbf24;border:1px solid rgba(255,255,255,0.1);cursor:pointer;",
  });
}
