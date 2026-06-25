"use client";

import { useState, useMemo, useCallback, useEffect } from "react";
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
  type ChartEvent,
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

// Two functions to roll a ball down.
// "bowl" is the simplest possible demo — a convex parabola with one minimum.
// "bumpy" has two valleys so the class can see gradient descent get stuck
// in a *local* minimum depending on where it starts.
interface FuncConfig {
  label: string;
  pretty: string;        // human-readable formula for the panel
  f: (x: number) => number;
  df: (x: number) => number;
  domain: [number, number];
  yMin: number;
  yMax: number;
  start: number;
  lr: number;            // a sensible default learning rate for this function
}

const FUNCS: Record<"bowl" | "bumpy", FuncConfig> = {
  bowl: {
    label: "Bowl",
    pretty: "f(x) = x²",
    f: (x) => x * x,
    df: (x) => 2 * x,            // slope of x² is 2x
    domain: [-5, 5],
    yMin: -2,
    yMax: 26,
    start: 4.2,
    lr: 0.1,
  },
  bumpy: {
    label: "Bumpy",
    pretty: "f(x) = ¼x⁴ − x² + 0.3x",
    f: (x) => 0.25 * x * x * x * x - x * x + 0.3 * x,
    df: (x) => x * x * x - 2 * x + 0.3,
    domain: [-2.6, 2.6],
    yMin: -2,
    yMax: 4,
    start: 1.7,                  // start on the right → falls into the shallow local min
    lr: 0.1,
  },
};

const BALL = "#ffde59";
const TRAIL = "rgba(91,156,255,0.9)";
const TANGENT = "#34d399";

export default function GradientDescent() {
  const [funcKey, setFuncKey] = useState<"bowl" | "bumpy">("bowl");
  const cfg = FUNCS[funcKey];

  const [x, setX] = useState(cfg.start);
  const [lr, setLr] = useState(cfg.lr);
  const [step, setStep] = useState(0);
  const [trail, setTrail] = useState<number[]>([]);   // every x visited so far
  const [running, setRunning] = useState(false);
  const [speed, setSpeed] = useState(550);            // ms per step — slow for demos
  const [converged, setConverged] = useState(false);
  const [diverged, setDiverged] = useState(false);

  // Reset all motion state — used when the function/start changes or on demand.
  const reset = useCallback(
    (startX: number) => {
      setRunning(false);
      setX(startX);
      setStep(0);
      setTrail([]);
      setConverged(false);
      setDiverged(false);
    },
    []
  );

  // Switching the function resets the ball to that function's start point.
  const pickFunc = (key: "bowl" | "bumpy") => {
    setFuncKey(key);
    setLr(FUNCS[key].lr);
    reset(FUNCS[key].start);
  };

  const grad = cfg.df(x);
  const fx = cfg.f(x);
  const stepSize = lr * grad;
  const nextX = x - stepSize;

  // One gradient-descent step: x ← x − η·f'(x)
  const tick = useCallback(() => {
    setTrail((t) => (t.length > 240 ? t : [...t, x]));
    setX((prev) => prev - lr * cfg.df(prev));
    setStep((s) => s + 1);
  }, [x, lr, cfg]);

  // Drive the animation. Re-runs whenever x changes, chaining the next step.
  // All state changes happen inside the timeout (never synchronously in the
  // effect body) so a converged/diverged run stops cleanly.
  useEffect(() => {
    if (!running) return;
    const id = setTimeout(() => {
      const g = cfg.df(x);
      if (!isFinite(x) || Math.abs(x) > 1e4) {
        setRunning(false);
        setDiverged(true);
        return;
      }
      if (Math.abs(g) < 1e-3) {
        setRunning(false);
        setConverged(true);
        return;
      }
      if (step > 400) {
        setRunning(false);
        return;
      }
      tick();
    }, speed);
    return () => clearTimeout(id);
  }, [running, x, step, speed, tick, cfg]);

  // Smooth curve of the function across its domain.
  const curve = useMemo(() => {
    const [a, b] = cfg.domain;
    const n = 220;
    return Array.from({ length: n + 1 }, (_, i) => {
      const xx = a + ((b - a) * i) / n;
      return { x: xx, y: cfg.f(xx) };
    });
  }, [cfg]);

  // Short tangent segment through the ball — its slope IS the gradient.
  const half = (cfg.domain[1] - cfg.domain[0]) * 0.13;
  const tangent = [
    { x: x - half, y: fx - grad * half },
    { x: x + half, y: fx + grad * half },
  ];

  const trailPoints = trail.map((tx) => ({ x: tx, y: cfg.f(tx) }));

  const chartData = {
    datasets: [
      {
        type: "line" as const,
        label: cfg.pretty,
        data: curve,
        borderColor: "rgba(255,255,255,0.45)",
        borderWidth: 2,
        pointRadius: 0,
        tension: 0.2,
        backgroundColor: "transparent",
      },
      {
        type: "line" as const,
        label: "_tangent",
        data: tangent,
        borderColor: TANGENT,
        borderWidth: 2.5,
        pointRadius: 0,
        tension: 0,
        backgroundColor: "transparent",
      },
      {
        type: "scatter" as const,
        label: "Path",
        data: trailPoints,
        backgroundColor: TRAIL,
        pointRadius: 3,
        pointHoverRadius: 4,
        borderColor: "rgba(91,156,255,0.5)",
        borderWidth: 1,
      },
      {
        type: "scatter" as const,
        label: "Ball",
        data: [{ x, y: fx }],
        backgroundColor: BALL,
        pointRadius: 9,
        pointHoverRadius: 11,
        borderColor: "#1a1a1a",
        borderWidth: 2,
      },
    ],
  };

  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    animation: { duration: 0 },
    // Click anywhere to drop the ball at that x and start fresh.
    onClick: (event: ChartEvent, _els: unknown[], chart: ChartJS) => {
      if (event.x == null) return;
      const cx = chart.scales.x.getValueForPixel(event.x);
      if (cx === undefined) return;
      const clamped = Math.max(cfg.domain[0], Math.min(cfg.domain[1], cx));
      reset(Math.round(clamped * 100) / 100);
    },
    scales: {
      x: {
        type: "linear" as const,
        min: cfg.domain[0],
        max: cfg.domain[1],
        title: { display: true, text: "x", color: "#ffde59", font: { size: 13 } },
        ticks: { color: "#d4d4d4" },
        grid: { color: "rgba(255,255,255,0.07)" },
      },
      y: {
        type: "linear" as const,
        min: cfg.yMin,
        max: cfg.yMax,
        title: { display: true, text: "f(x)  —  the loss", color: "#ffde59", font: { size: 13 } },
        ticks: { color: "#d4d4d4" },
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
        filter: (item: { dataset: { label?: string } }) =>
          !item.dataset.label?.startsWith("_"),
        callbacks: {
          label: (ctx: { raw: unknown }) => {
            const pt = ctx.raw as { x: number; y: number };
            return `(${pt.x.toFixed(2)}, ${pt.y.toFixed(2)})`;
          },
        },
      },
    },
  };

  const num = (n: number, digits = 2) => (
    <span style={{ color: "#ffde59", fontFamily: "var(--font-lexend), sans-serif" }}>
      {isFinite(n) ? parseFloat(n.toFixed(digits)) : "∞"}
    </span>
  );

  const stepStyle: React.CSSProperties = {
    color: "#f5f5f5",
    fontStyle: "italic",
    fontFamily: "Georgia, serif",
    fontWeight: 400,
    fontSize: 16,
  };

  const lrHot = lr > (funcKey === "bowl" ? 0.9 : 0.55);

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
            <h1 className="text-2xl font-bold" style={{ color: "#ffde59" }}>Gradient Descent</h1>
            <p className="text-sm font-light" style={{ color: "#999" }}>
              Roll a ball downhill to find the minimum — click the curve to drop it anywhere, then watch it step down the slope
            </p>
          </div>
          <div className="text-xs px-3 py-1 rounded-full font-medium" style={{ background: "#525252", color: "#ffde59", border: "1px solid #e6c73a" }}>
            Optimisation Demo
          </div>
        </div>
      </header>

      <div className="flex-1 max-w-6xl w-full mx-auto px-8 py-6 flex flex-col gap-6">
        <div className="flex flex-col lg:flex-row gap-6" style={{ minHeight: 480 }}>
          {/* Chart */}
          <div className="flex-1 rounded-xl p-4" style={{ background: "#4a4a4a", border: "1px solid #5a5a5a", minHeight: 460, cursor: "crosshair" }}>
            <Chart type="scatter" data={chartData} options={chartOptions} />
          </div>

          {/* Controls panel */}
          <div className="rounded-xl flex flex-col overflow-hidden" style={{ background: "#383838", border: "1px solid #5a5a5a", width: "100%", maxWidth: 340 }}>

            {/* Function picker */}
            <div className="px-5 py-4 flex flex-col gap-3" style={{ borderBottom: "1px solid #4a4a4a" }}>
              <span className="text-sm font-semibold">Function to minimise</span>
              <div className="flex rounded-lg overflow-hidden" style={{ border: "1px solid #555" }}>
                {(["bowl", "bumpy"] as const).map((key) => (
                  <button
                    key={key}
                    onClick={() => pickFunc(key)}
                    className="flex-1 py-2 text-xs font-medium transition-all"
                    style={{
                      background: funcKey === key ? "#525252" : "transparent",
                      color: funcKey === key ? "#ffde59" : "#666",
                      cursor: "pointer",
                    }}
                  >
                    {FUNCS[key].label}
                  </button>
                ))}
              </div>
              <span className="text-center" style={{ ...stepStyle, fontSize: 17 }}>{cfg.pretty}</span>
            </div>

            {/* The update rule, live */}
            <div className="px-6 py-5 flex flex-col gap-4" style={{ borderBottom: "1px solid #4a4a4a" }}>
              <span className="text-sm font-semibold">The update rule</span>
              <div className="flex flex-col gap-3">
                <span style={stepStyle}>
                  gradient = f&apos;(x) = {num(grad)}
                </span>
                <span style={stepStyle}>
                  step = η · f&apos;(x) = {num(lr)} · {num(grad)} = {num(stepSize)}
                </span>
                <span style={stepStyle}>
                  x ← x − step = {num(x)} − {num(stepSize)} = {num(nextX)}
                </span>
              </div>
              <p className="text-xs font-light leading-relaxed" style={{ color: "#777" }}>
                The <span style={{ color: TANGENT }}>green tangent</span> is the slope at the ball. We step <em>against</em> it — downhill — by a fraction η.
              </p>
            </div>

            {/* Learning rate */}
            <div className="px-6 py-5 flex flex-col gap-3" style={{ borderBottom: "1px solid #4a4a4a" }}>
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">Learning rate η</span>
                <span className="text-sm font-medium tabular-nums" style={{ color: lrHot ? "#ff6b6b" : "#ffde59" }}>{lr.toFixed(2)}</span>
              </div>
              <input
                type="range" min={0.01} max={funcKey === "bowl" ? 1.2 : 0.7} step={0.01} value={lr}
                onChange={(e) => setLr(parseFloat(e.target.value))}
                className="w-full"
                style={{ accentColor: lrHot ? "#ff6b6b" : "#ffde59", cursor: "pointer" }}
              />
              <p className="text-xs font-light leading-relaxed" style={{ color: lrHot ? "#ff9b9b" : "#777" }}>
                {lrHot
                  ? "Too big — the ball overshoots the bottom and bounces out. Watch it diverge."
                  : "Too small crawls; too big overshoots. Crank it up to see it blow up."}
              </p>
            </div>

            {/* Run controls */}
            <div className="px-6 py-5 flex flex-col gap-4">
              <div className="flex gap-2">
                <button
                  onClick={tick}
                  disabled={running}
                  className="flex-1 py-2.5 rounded-lg font-semibold text-sm transition-all"
                  style={{
                    background: "#525252", color: running ? "#666" : "#f5f5f5",
                    border: "1px solid #666", cursor: running ? "not-allowed" : "pointer",
                  }}
                >
                  Step
                </button>
                <button
                  onClick={() => { setConverged(false); setDiverged(false); setRunning((r) => !r); }}
                  className="flex-1 py-2.5 rounded-lg font-semibold text-sm transition-all"
                  style={{ background: running ? "#e6c73a" : "#ffde59", color: "#1a1a1a", cursor: "pointer" }}
                >
                  {running ? "Pause" : "Run"}
                </button>
                <button
                  onClick={() => reset(cfg.start)}
                  className="px-3 py-2.5 rounded-lg font-semibold text-sm transition-all"
                  style={{ background: "#525252", color: "#f5f5f5", border: "1px solid #666", cursor: "pointer" }}
                >
                  Reset
                </button>
              </div>

              {/* Speed */}
              <div className="flex items-center gap-3">
                <span className="text-xs font-light" style={{ color: "#aaa", minWidth: 42 }}>Speed</span>
                <input
                  type="range" min={80} max={900} step={10} value={950 - speed}
                  onChange={(e) => setSpeed(950 - parseFloat(e.target.value))}
                  className="flex-1"
                  style={{ accentColor: "#ffde59", cursor: "pointer" }}
                />
              </div>

              {/* Live readouts */}
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg py-2" style={{ background: "#2e2e2e" }}>
                  <div className="text-xs font-light" style={{ color: "#888" }}>step</div>
                  <div className="text-base font-bold tabular-nums" style={{ color: "#f5f5f5" }}>{step}</div>
                </div>
                <div className="rounded-lg py-2" style={{ background: "#2e2e2e" }}>
                  <div className="text-xs font-light" style={{ color: "#888" }}>x</div>
                  <div className="text-base font-bold tabular-nums" style={{ color: "#f5f5f5" }}>{isFinite(x) ? x.toFixed(2) : "∞"}</div>
                </div>
                <div className="rounded-lg py-2" style={{ background: "rgba(255,222,89,0.08)", border: "1px solid rgba(255,222,89,0.35)" }}>
                  <div className="text-xs font-light" style={{ color: "#888" }}>loss</div>
                  <div className="text-base font-bold tabular-nums" style={{ color: "#ffde59" }}>{isFinite(fx) ? fx.toFixed(2) : "∞"}</div>
                </div>
              </div>

              {converged && (
                <div className="rounded-lg px-4 py-2.5 text-sm font-medium text-center" style={{ background: "rgba(52,211,153,0.12)", border: "1px solid rgba(52,211,153,0.4)", color: "#34d399" }}>
                  Converged — the slope is ~0, so we&apos;ve hit a minimum.
                </div>
              )}
              {diverged && (
                <div className="rounded-lg px-4 py-2.5 text-sm font-medium text-center" style={{ background: "rgba(255,107,107,0.12)", border: "1px solid rgba(255,107,107,0.4)", color: "#ff6b6b" }}>
                  Diverged — η is too large, the steps overshoot and explode.
                </div>
              )}
              {funcKey === "bumpy" && !diverged && (
                <p className="text-xs font-light leading-relaxed" style={{ color: "#777" }}>
                  Try dropping the ball on the left vs the right: gradient descent finds the <em>nearest</em> valley, not always the deepest one.
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
