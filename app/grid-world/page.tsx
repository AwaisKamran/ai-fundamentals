"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import {
  Chart as ChartJS,
  LinearScale,
  PointElement,
  LineElement,
  Tooltip,
  Legend,
  ScatterController,
  LineController,
} from "chart.js";
import { Chart } from "react-chartjs-2";

ChartJS.register(
  LinearScale,
  PointElement,
  LineElement,
  Tooltip,
  Legend,
  ScatterController,
  LineController
);

// --- The world -------------------------------------------------------------
type Cell = "empty" | "wall" | "pit" | "goal";

// A small maze: start bottom-left, treasure top-right, a couple of walls and
// one pit to make the path non-trivial (but always solvable).
const LAYOUT: Cell[][] = [
  ["empty", "empty", "empty", "wall", "goal"],
  ["empty", "wall", "empty", "empty", "empty"],
  ["empty", "wall", "empty", "pit", "empty"],
  ["empty", "empty", "empty", "empty", "empty"],
];
const ROWS = LAYOUT.length;
const COLS = LAYOUT[0].length;
const START: [number, number] = [3, 0];

const GOAL_REWARD = 1;
const PIT_REWARD = -1;
const STEP_COST = -0.04;     // small penalty per move → prefer short paths
const MAX_STEPS = 80;        // give up an episode after this many moves

const ARROWS = ["↑", "↓", "←", "→"];
const makeQ = () => Array.from({ length: ROWS * COLS }, () => [0, 0, 0, 0]);
const randInt = (n: number) => Math.floor(Math.random() * n);

// Apply an action, respecting walls and edges (bumping a wall = stay put).
function move(r: number, c: number, a: number): [number, number] {
  let nr = r, nc = c;
  if (a === 0) nr = r - 1;
  else if (a === 1) nr = r + 1;
  else if (a === 2) nc = c - 1;
  else nc = c + 1;
  if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) return [r, c];
  if (LAYOUT[nr][nc] === "wall") return [r, c];
  return [nr, nc];
}

function bestAction(qs: number[]): number {
  const max = Math.max(...qs);
  const ties: number[] = [];
  for (let i = 0; i < 4; i++) if (qs[i] === max) ties.push(i);
  return ties[randInt(ties.length)];
}

type Outcome = "goal" | "pit" | "timeout" | null;

interface Learn {
  q: number[][];
  pos: [number, number];
  epStep: number;
  epReward: number;
  episodes: number;
  history: { ep: number; reward: number }[];
  outcome: Outcome;
}
interface Params { alpha: number; gamma: number; epsilon: number; }

const initialLearn = (): Learn => ({
  q: makeQ(), pos: START, epStep: 0, epReward: 0, episodes: 0, history: [], outcome: null,
});

// Pure one-step transition. Called only from handlers/effects (never render),
// so the Math.random inside is safe. Returns the next state + whether the
// episode just ended. `learn` updates Q; `greedy` disables exploration.
function simulate(state: Learn, P: Params, learn: boolean, greedy: boolean): { next: Learn; ended: boolean } {
  const { q, pos, epStep, epReward, episodes, history } = state;
  const [r, c] = pos;
  const s = r * COLS + c;

  const a = !greedy && Math.random() < P.epsilon ? randInt(4) : bestAction(q[s]);
  const [nr, nc] = move(r, c, a);
  const ns = nr * COLS + nc;
  const cell = LAYOUT[nr][nc];

  let reward = STEP_COST;
  let done = false;
  if (cell === "goal") { reward = GOAL_REWARD; done = true; }
  else if (cell === "pit") { reward = PIT_REWARD; done = true; }

  let nq = q;
  if (learn) {
    // Q(s,a) ← Q(s,a) + α [ r + γ·maxₐ Q(s',a') − Q(s,a) ]
    const old = q[s][a];
    const target = done ? reward : reward + P.gamma * Math.max(...q[ns]);
    nq = q.slice();
    nq[s] = q[s].slice();
    nq[s][a] = old + P.alpha * (target - old);
  }

  let nEpStep = epStep + 1;
  let nEpReward = epReward + reward;
  let nPos: [number, number] = [nr, nc];
  let nEpisodes = episodes;
  let nHistory = history;
  let nOutcome = state.outcome;
  let ended = false;

  if (done || nEpStep >= MAX_STEPS) {
    ended = true;
    nEpisodes = episodes + 1;
    nHistory = history.concat({ ep: nEpisodes, reward: nEpReward });
    if (nHistory.length > 1000) nHistory = nHistory.slice(nHistory.length - 1000);
    nOutcome = done ? (cell === "goal" ? "goal" : "pit") : "timeout";
    nPos = START;
    nEpStep = 0;
    nEpReward = 0;
  }

  return {
    next: { q: nq, pos: nPos, epStep: nEpStep, epReward: nEpReward, episodes: nEpisodes, history: nHistory, outcome: nOutcome },
    ended,
  };
}

export default function GridWorld() {
  const [alpha, setAlpha] = useState(0.5);     // learning rate
  const [gamma, setGamma] = useState(0.9);     // discount (how much future counts)
  const [epsilon, setEpsilon] = useState(0.2); // exploration
  const [speed, setSpeed] = useState(70);
  const [running, setRunning] = useState(false);
  const [playing, setPlaying] = useState(false); // animating the greedy "best path"
  const [showBrain, setShowBrain] = useState(false);
  const [learn, setLearn] = useState<Learn>(initialLearn);

  const P: Params = { alpha, gamma, epsilon };

  // Continuous training — chained via the `learn` dependency: each new state
  // re-arms the next step. All state writes happen inside the timeout.
  useEffect(() => {
    if (!running) return;
    const id = setTimeout(() => {
      setLearn(simulate(learn, P, true, false).next);
    }, speed);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, learn, speed, alpha, gamma, epsilon]);

  // Animated greedy run — shows the path the agent has learned, then stops.
  useEffect(() => {
    if (!playing) return;
    const id = setTimeout(() => {
      const { next, ended } = simulate(learn, P, false, true);
      setLearn(next);
      if (ended) setPlaying(false);
    }, Math.max(speed, 160));
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, learn, speed, alpha, gamma, epsilon]);

  const stopAll = () => { setRunning(false); setPlaying(false); };
  const onStep = () => { stopAll(); setLearn(simulate(learn, P, true, false).next); };
  const onTrain = () => { setPlaying(false); setRunning((r) => !r); };
  const onPlay = () => {
    setRunning(false);
    setLearn((s) => ({ ...s, pos: START, epStep: 0, epReward: 0 }));
    setPlaying(true);
  };
  const onSkip = () => {
    stopAll();
    let cur = learn;
    const target = cur.episodes + 25;
    let guard = 0;
    while (cur.episodes < target && guard < 40000) { cur = simulate(cur, P, true, false).next; guard++; }
    setLearn(cur);
  };
  const onReset = () => { stopAll(); setLearn(initialLearn()); };

  // --- Derived values for rendering ----------------------------------------
  const { q, pos, episodes, history, outcome } = learn;
  const [ar, ac] = pos;
  const vals = q.map((qs) => Math.max(...qs)); // state value V(s) = max over actions
  let maxPos = 1e-4;
  let maxNeg = 1e-4;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (LAYOUT[r][c] !== "empty") continue;
      const v = vals[r * COLS + c];
      if (v > 0) maxPos = Math.max(maxPos, v);
      if (v < 0) maxNeg = Math.max(maxNeg, -v);
    }
  }

  const cellShade = (r: number, c: number): string | undefined => {
    if (!showBrain || LAYOUT[r][c] !== "empty") return undefined;
    const v = vals[r * COLS + c];
    if (Math.abs(v) < 1e-4) return undefined;
    return v >= 0
      ? `rgba(255,222,89,${Math.min(0.6, (v / maxPos) * 0.6)})`
      : `rgba(255,107,107,${Math.min(0.5, (-v / maxNeg) * 0.5)})`;
  };

  const lastReward = history.length ? history[history.length - 1].reward : null;

  // Reward-per-episode chart, with a 10-episode moving average for the trend.
  const smooth = history.map((_, i) => {
    const w = history.slice(Math.max(0, i - 9), i + 1);
    return { x: history[i].ep, y: w.reduce((sum, p) => sum + p.reward, 0) / w.length };
  });
  const maxEp = Math.max(20, episodes);
  const chartData = {
    datasets: [
      {
        type: "line" as const,
        label: "reward (per episode)",
        data: history.map((p) => ({ x: p.ep, y: p.reward })),
        borderColor: "rgba(255,222,89,0.25)",
        borderWidth: 1,
        pointRadius: 0,
        tension: 0.1,
        backgroundColor: "transparent",
      },
      {
        type: "line" as const,
        label: "smoothed trend",
        data: smooth,
        borderColor: "#ffde59",
        borderWidth: 2.5,
        pointRadius: 0,
        tension: 0.25,
        backgroundColor: "transparent",
      },
      {
        type: "line" as const,
        label: "_zero",
        data: [{ x: 0, y: 0 }, { x: maxEp, y: 0 }],
        borderColor: "rgba(255,255,255,0.18)",
        borderWidth: 1,
        borderDash: [4, 4],
        pointRadius: 0,
        tension: 0,
        backgroundColor: "transparent",
      },
    ],
  };
  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    animation: { duration: 0 },
    scales: {
      x: {
        type: "linear" as const,
        min: 0,
        max: maxEp,
        title: { display: true, text: "episode", color: "#ffde59", font: { size: 12 } },
        ticks: { color: "#d4d4d4" },
        grid: { color: "rgba(255,255,255,0.07)" },
      },
      y: {
        type: "linear" as const,
        min: -1.1,
        max: 1.1,
        title: { display: true, text: "reward", color: "#ffde59", font: { size: 12 } },
        ticks: { color: "#d4d4d4", stepSize: 0.5 },
        grid: { color: "rgba(255,255,255,0.07)" },
      },
    },
    plugins: {
      legend: {
        labels: {
          color: "#f5f5f5",
          boxWidth: 12,
          filter: (item: { text: string }) => !item.text.startsWith("_"),
        },
      },
      tooltip: {
        backgroundColor: "#2a2a2a",
        titleColor: "#ffde59",
        bodyColor: "#f5f5f5",
        borderColor: "#ffde59",
        borderWidth: 1,
        filter: (item: { dataset: { label?: string } }) => !item.dataset.label?.startsWith("_"),
      },
    },
  };

  const outcomeBadge = () => {
    if (!outcome) return { text: "—", color: "#888", bg: "#2e2e2e" };
    if (outcome === "goal") return { text: "Reached treasure 🏆", color: "#34d399", bg: "rgba(52,211,153,0.12)" };
    if (outcome === "pit") return { text: "Fell in a pit 🕳️", color: "#ff6b6b", bg: "rgba(255,107,107,0.12)" };
    return { text: "Gave up (timeout)", color: "#aaa", bg: "#2e2e2e" };
  };
  const badge = outcomeBadge();

  const epsHint =
    epsilon === 0
      ? "Never explores — it can get stuck repeating the first path it stumbles on."
      : epsilon >= 0.8
      ? "Almost always wandering randomly — it barely uses what it has learned."
      : "Mostly follows its best guess, occasionally tries something new.";

  return (
    <main className="min-h-screen flex flex-col" style={{ background: "#404040", color: "#f5f5f5" }}>
      <header className="px-8 py-5 border-b" style={{ borderColor: "#5a5a5a" }}>
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <div className="flex flex-col gap-1">
            <Link href="/" className="flex items-center gap-1.5 text-xs w-fit font-light" style={{ color: "#999" }}>
              <svg width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5 8.25 12l7.5-7.5" />
              </svg>
              ML Fundamentals
            </Link>
            <h1 className="text-2xl font-bold" style={{ color: "#ffde59" }}>Reinforcement Learning</h1>
            <p className="text-sm font-light" style={{ color: "#999" }}>
              Hit <span style={{ color: "#ffde59" }}>Train</span> and watch the robot learn — by trial and error — to reach the treasure and avoid the pits
            </p>
          </div>
          <div className="text-xs px-3 py-1 rounded-full font-medium" style={{ background: "#525252", color: "#ffde59", border: "1px solid #e6c73a" }}>
            Grid World
          </div>
        </div>
      </header>

      <div className="flex-1 max-w-6xl w-full mx-auto px-8 py-6 flex flex-col gap-6">
        <div className="flex flex-col lg:flex-row gap-6">
          {/* Left: grid + chart */}
          <div className="flex-1 flex flex-col gap-6">
            {/* Grid */}
            <div className="rounded-xl p-5 flex flex-col items-center gap-4" style={{ background: "#4a4a4a", border: "1px solid #5a5a5a" }}>
              <div className="grid w-full" style={{ gridTemplateColumns: `repeat(${COLS}, 1fr)`, gap: 8, maxWidth: 460 }}>
                {LAYOUT.map((rowArr, r) =>
                  rowArr.map((type, c) => {
                    const sIdx = r * COLS + c;
                    const isAgent = ar === r && ac === c;
                    const isStart = START[0] === r && START[1] === c;
                    const wall = type === "wall";
                    const learned = type === "empty" && Math.abs(vals[sIdx]) > 0.02;
                    return (
                      <div
                        key={`${r}-${c}`}
                        className="relative rounded-lg flex items-center justify-center"
                        style={{
                          aspectRatio: "1 / 1",
                          background: wall ? "#2a2a2a" : cellShade(r, c) ?? "#5a5a5a",
                          border: isStart ? "2px dashed rgba(255,222,89,0.5)" : "1px solid #494949",
                          fontSize: 26,
                          lineHeight: 1,
                          transition: "background 0.15s",
                        }}
                      >
                        {showBrain && learned && !isAgent && (
                          <span className="absolute" style={{ fontSize: 22, fontWeight: 700, color: vals[sIdx] >= 0 ? "rgba(26,26,26,0.55)" : "rgba(255,255,255,0.5)" }}>
                            {ARROWS[bestAction(q[sIdx])]}
                          </span>
                        )}
                        {showBrain && learned && (
                          <span className="absolute" style={{ bottom: 2, right: 4, fontSize: 9, color: "rgba(0,0,0,0.5)" }}>
                            {vals[sIdx].toFixed(2)}
                          </span>
                        )}
                        <span className="relative">
                          {isAgent ? "🤖" : type === "goal" ? "🏆" : type === "pit" ? "🕳️" : ""}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>
              <p className="text-xs font-light text-center" style={{ color: "#888" }}>
                🤖 agent · 🏆 treasure <span style={{ color: "#34d399" }}>+1</span> · 🕳️ pit <span style={{ color: "#ff6b6b" }}>−1</span> · every step <span style={{ color: "#ccc" }}>−0.04</span> (so shorter paths win)
              </p>
            </div>

            {/* Reward chart */}
            <div className="rounded-xl p-4" style={{ background: "#4a4a4a", border: "1px solid #5a5a5a", height: 230 }}>
              <Chart type="scatter" data={chartData} options={chartOptions} />
            </div>
          </div>

          {/* Right: controls */}
          <div className="rounded-xl flex flex-col overflow-hidden" style={{ background: "#383838", border: "1px solid #5a5a5a", width: "100%", maxWidth: 340 }}>

            {/* Hero controls */}
            <div className="px-6 py-5 flex flex-col gap-3" style={{ borderBottom: "1px solid #4a4a4a" }}>
              <div className="flex gap-2">
                <button onClick={onStep} className="flex-1 py-2.5 rounded-lg font-semibold text-sm transition-all" style={{ background: "#525252", color: "#f5f5f5", border: "1px solid #666", cursor: "pointer" }}>
                  Step
                </button>
                <button onClick={onTrain} className="flex-1 py-2.5 rounded-lg font-semibold text-sm transition-all" style={{ background: running ? "#e6c73a" : "#ffde59", color: "#1a1a1a", cursor: "pointer" }}>
                  {running ? "Pause" : "Train"}
                </button>
                <button onClick={onReset} className="px-3 py-2.5 rounded-lg font-semibold text-sm transition-all" style={{ background: "#525252", color: "#f5f5f5", border: "1px solid #666", cursor: "pointer" }}>
                  Reset
                </button>
              </div>
              <div className="flex gap-2">
                <button onClick={onSkip} className="flex-1 py-2 rounded-lg text-sm font-medium transition-all" style={{ background: "#525252", color: "#ffde59", border: "1px solid #e6c73a", cursor: "pointer" }}>
                  Train 25 episodes ⏩
                </button>
                <button onClick={onPlay} className="flex-1 py-2 rounded-lg text-sm font-medium transition-all" style={{ background: playing ? "#e6c73a" : "#525252", color: playing ? "#1a1a1a" : "#34d399", border: "1px solid " + (playing ? "#e6c73a" : "#34d399"), cursor: "pointer" }}>
                  {playing ? "Playing…" : "Play best path"}
                </button>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs font-light" style={{ color: "#aaa", minWidth: 42 }}>Speed</span>
                <input type="range" min={15} max={400} step={5} value={415 - speed} onChange={(e) => setSpeed(415 - parseFloat(e.target.value))} className="flex-1" style={{ accentColor: "#ffde59", cursor: "pointer" }} />
              </div>
            </div>

            {/* Stats */}
            <div className="px-6 py-4 flex flex-col gap-2" style={{ borderBottom: "1px solid #4a4a4a" }}>
              <div className="grid grid-cols-2 gap-2 text-center">
                <div className="rounded-lg py-2" style={{ background: "#2e2e2e" }}>
                  <div className="text-xs font-light" style={{ color: "#888" }}>episodes</div>
                  <div className="text-base font-bold tabular-nums" style={{ color: "#f5f5f5" }}>{episodes}</div>
                </div>
                <div className="rounded-lg py-2" style={{ background: "rgba(255,222,89,0.08)", border: "1px solid rgba(255,222,89,0.35)" }}>
                  <div className="text-xs font-light" style={{ color: "#888" }}>last reward</div>
                  <div className="text-base font-bold tabular-nums" style={{ color: "#ffde59" }}>{lastReward === null ? "—" : lastReward.toFixed(2)}</div>
                </div>
              </div>
              <div className="rounded-lg py-2 text-center text-sm font-medium" style={{ background: badge.bg, color: badge.color }}>
                {badge.text}
              </div>
            </div>

            {/* Show its brain */}
            <div className="px-6 py-5 flex flex-col gap-3" style={{ borderBottom: "1px solid #4a4a4a" }}>
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">Show its brain</span>
                <button onClick={() => setShowBrain((v) => !v)} className="text-xs font-medium px-3 py-1.5 rounded-lg transition-all" style={{ background: showBrain ? "#ffde59" : "#525252", color: showBrain ? "#1a1a1a" : "#ccc", border: "1px solid " + (showBrain ? "#ffde59" : "#666"), cursor: "pointer" }}>
                  {showBrain ? "On" : "Off"}
                </button>
              </div>
              <p className="text-xs font-light leading-relaxed" style={{ color: "#777" }}>
                Shades each square by how good the agent thinks it is, with an arrow for its best move. Watch the glow spread out from the treasure as it learns.
              </p>
            </div>

            {/* Exploration */}
            <div className="px-6 py-5 flex flex-col gap-3" style={{ borderBottom: "1px solid #4a4a4a" }}>
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">Exploration ε</span>
                <span className="text-sm font-medium tabular-nums" style={{ color: "#ffde59" }}>{epsilon.toFixed(2)}</span>
              </div>
              <input type="range" min={0} max={1} step={0.01} value={epsilon} onChange={(e) => setEpsilon(parseFloat(e.target.value))} className="w-full" style={{ accentColor: "#ffde59", cursor: "pointer" }} />
              <p className="text-xs font-light leading-relaxed" style={{ color: "#777" }}>{epsHint}</p>
            </div>

            {/* Advanced knobs */}
            <div className="px-6 py-5 flex flex-col gap-4">
              <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: "#888" }}>Advanced</span>
              <div className="flex items-center gap-3">
                <span style={{ fontSize: 14, fontStyle: "italic", fontFamily: "Georgia, serif", minWidth: 56, color: "#ccc" }}>α learn</span>
                <span className="text-xs tabular-nums" style={{ minWidth: 30, color: "#ffde59" }}>{alpha.toFixed(2)}</span>
                <input type="range" min={0.05} max={1} step={0.05} value={alpha} onChange={(e) => setAlpha(parseFloat(e.target.value))} className="flex-1" style={{ accentColor: "#ffde59", cursor: "pointer" }} />
              </div>
              <div className="flex items-center gap-3">
                <span style={{ fontSize: 14, fontStyle: "italic", fontFamily: "Georgia, serif", minWidth: 56, color: "#ccc" }}>γ future</span>
                <span className="text-xs tabular-nums" style={{ minWidth: 30, color: "#ffde59" }}>{gamma.toFixed(2)}</span>
                <input type="range" min={0} max={0.99} step={0.01} value={gamma} onChange={(e) => setGamma(parseFloat(e.target.value))} className="flex-1" style={{ accentColor: "#ffde59", cursor: "pointer" }} />
              </div>
              <p className="text-xs font-light leading-relaxed" style={{ color: "#777" }}>
                <span style={{ color: "#ffde59" }}>α</span> is the same learning rate from <Link href="/gradient-descent" style={{ color: "#ffde59" }}>gradient descent</Link>; <span style={{ color: "#ffde59" }}>γ</span> sets how much the agent cares about future rewards vs right now.
              </p>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
