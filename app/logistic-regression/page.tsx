"use client";

import { useState, useMemo, useEffect } from "react";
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

interface Pt {
  x: number; // hours studied
  y: 0 | 1;  // 0 = failed, 1 = passed
}

// Hours studied → did the student pass? A classic, separable-ish example
// with a little overlap around the middle so the boundary isn't trivial.
const DEFAULT_DATA: Pt[] = [
  { x: 0.5, y: 0 }, { x: 1, y: 0 }, { x: 1.5, y: 0 }, { x: 2, y: 0 },
  { x: 2.5, y: 0 }, { x: 3, y: 0 }, { x: 3.5, y: 0 }, { x: 4, y: 0 },
  { x: 4, y: 1 }, { x: 4.5, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 1 },
  { x: 5.5, y: 1 }, { x: 6, y: 0 }, { x: 6, y: 1 }, { x: 6.5, y: 1 },
  { x: 7, y: 1 }, { x: 7.5, y: 1 }, { x: 8, y: 1 }, { x: 8.5, y: 1 },
  { x: 9, y: 1 }, { x: 9.5, y: 1 },
];

const PASS = "#34d399";
const FAIL = "#ff6b6b";
const X_MIN = 0;
const X_MAX = 10;
const FIT_LR = 0.6;        // learning rate in standardised space — converges nicely
const FIT_MAX_STEPS = 300;

const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));

export default function LogisticRegression() {
  const [data, setData] = useState<Pt[]>(DEFAULT_DATA);
  const [w, setW] = useState(0.4);   // weight (steepness of the sigmoid)
  const [b, setB] = useState(-1.5);  // bias (shifts the curve left/right)
  const [addClass, setAddClass] = useState<0 | 1>(1);
  const [predX, setPredX] = useState<string>("");
  const [fitting, setFitting] = useState(false);
  const [fitStep, setFitStep] = useState(0);

  // Standardisation stats — gradient descent is far more stable on centred,
  // unit-scale inputs, so we fit in z-space and convert back to (w, b).
  const stats = useMemo(() => {
    const xs = data.map((d) => d.x);
    const mean = xs.reduce((s, v) => s + v, 0) / (xs.length || 1);
    const variance = xs.reduce((s, v) => s + (v - mean) ** 2, 0) / (xs.length || 1);
    return { mean, std: Math.max(Math.sqrt(variance), 1e-6) };
  }, [data]);

  // Cross-entropy (log) loss — the thing gradient descent is minimising.
  const loss = useMemo(() => {
    if (!data.length) return 0;
    let sum = 0;
    for (const d of data) {
      const p = Math.min(Math.max(sigmoid(w * d.x + b), 1e-7), 1 - 1e-7);
      sum += -(d.y * Math.log(p) + (1 - d.y) * Math.log(1 - p));
    }
    return sum / data.length;
  }, [data, w, b]);

  const accuracy = useMemo(() => {
    if (!data.length) return 0;
    const correct = data.filter((d) => (sigmoid(w * d.x + b) >= 0.5 ? 1 : 0) === d.y).length;
    return correct / data.length;
  }, [data, w, b]);

  // One gradient-descent step on cross-entropy, done in standardised space.
  // State updates live inside the timeout so the stop condition is async.
  useEffect(() => {
    if (!fitting) return;
    const id = setTimeout(() => {
      if (fitStep >= FIT_MAX_STEPS) { setFitting(false); return; }
      const { mean, std } = stats;
      // current (w, b) expressed in z-space
      let wz = w * std;
      let bz = w * mean + b;
      let gw = 0;
      let gb = 0;
      for (const d of data) {
        const z = (d.x - mean) / std;
        const p = sigmoid(wz * z + bz);
        gw += (p - d.y) * z;
        gb += p - d.y;
      }
      gw /= data.length;
      gb /= data.length;
      wz -= FIT_LR * gw;
      bz -= FIT_LR * gb;
      // convert back to original (hours) units
      setW(wz / std);
      setB(bz - (wz * mean) / std);
      setFitStep((s) => s + 1);
      if (Math.abs(gw) < 1e-3 && Math.abs(gb) < 1e-3) setFitting(false);
    }, 45);
    return () => clearTimeout(id);
  }, [fitting, fitStep, w, b, data, stats]);

  const startFit = () => { setFitStep(0); setFitting(true); };
  const resetData = () => { setFitting(false); setData(DEFAULT_DATA); setW(0.4); setB(-1.5); setPredX(""); };

  // The sigmoid probability curve across the x range.
  const curve = useMemo(() => {
    const n = 200;
    return Array.from({ length: n + 1 }, (_, i) => {
      const x = X_MIN + ((X_MAX - X_MIN) * i) / n;
      return { x, y: sigmoid(w * x + b) };
    });
  }, [w, b]);

  // Decision boundary: where p = 0.5, i.e. w·x + b = 0  →  x = −b/w
  const boundaryX = Math.abs(w) > 1e-6 ? -b / w : null;
  const boundaryInRange = boundaryX !== null && boundaryX >= X_MIN && boundaryX <= X_MAX;

  const predNum = predX !== "" ? parseFloat(predX) : null;
  const predProb =
    predNum !== null && !isNaN(predNum) ? sigmoid(w * predNum + b) : null;

  const passPts = data.filter((d) => d.y === 1);
  const failPts = data.filter((d) => d.y === 0);

  const chartData = {
    datasets: [
      {
        type: "line" as const,
        label: "p = σ(w·x + b)",
        data: curve,
        borderColor: "#ffde59",
        borderWidth: 2.5,
        pointRadius: 0,
        tension: 0.3,
        backgroundColor: "transparent",
      },
      {
        type: "line" as const,
        label: "_half",
        data: [{ x: X_MIN, y: 0.5 }, { x: X_MAX, y: 0.5 }],
        borderColor: "rgba(255,255,255,0.25)",
        borderWidth: 1,
        borderDash: [4, 4],
        pointRadius: 0,
        tension: 0,
        backgroundColor: "transparent",
      },
      ...(boundaryInRange
        ? [{
            type: "line" as const,
            label: "_boundary",
            data: [{ x: boundaryX!, y: -0.05 }, { x: boundaryX!, y: 1.05 }],
            borderColor: "#c084fc",
            borderWidth: 2,
            borderDash: [6, 4],
            pointRadius: 0,
            tension: 0,
            backgroundColor: "transparent",
          }]
        : []),
      {
        type: "scatter" as const,
        label: "Passed",
        data: passPts,
        backgroundColor: PASS,
        pointRadius: 6,
        pointHoverRadius: 8,
        borderColor: "#1a1a1a",
        borderWidth: 1,
      },
      {
        type: "scatter" as const,
        label: "Failed",
        data: failPts,
        backgroundColor: FAIL,
        pointRadius: 6,
        pointHoverRadius: 8,
        borderColor: "#1a1a1a",
        borderWidth: 1,
      },
      ...(predProb !== null && predNum !== null
        ? [{
            type: "scatter" as const,
            label: "_pred",
            data: [{ x: predNum, y: predProb }],
            backgroundColor: "#5b9cff",
            pointRadius: 8,
            pointHoverRadius: 10,
            borderColor: "#fff",
            borderWidth: 2,
          }]
        : []),
    ],
  };

  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    animation: { duration: 0 },
    // Click to add a point of the selected class at that x.
    onClick: (event: ChartEvent, _els: unknown[], chart: ChartJS) => {
      if (event.x == null) return;
      const cx = chart.scales.x.getValueForPixel(event.x);
      if (cx === undefined) return;
      const clamped = Math.max(X_MIN, Math.min(X_MAX, cx));
      setData((d) => [...d, { x: Math.round(clamped * 10) / 10, y: addClass }]);
    },
    scales: {
      x: {
        type: "linear" as const,
        min: X_MIN, max: X_MAX,
        title: { display: true, text: "hours studied", color: "#ffde59", font: { size: 13 } },
        ticks: { color: "#d4d4d4" },
        grid: { color: "rgba(255,255,255,0.07)" },
      },
      y: {
        type: "linear" as const,
        min: -0.1, max: 1.1,
        title: { display: true, text: "probability of passing", color: "#ffde59", font: { size: 13 } },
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
        filter: (item: { dataset: { label?: string } }) =>
          !item.dataset.label?.startsWith("_"),
        callbacks: {
          label: (ctx: { raw: unknown; dataset: { label?: string } }) => {
            const pt = ctx.raw as { x: number; y: number };
            if (ctx.dataset.label === "Passed" || ctx.dataset.label === "Failed")
              return `${ctx.dataset.label} · ${pt.x}h`;
            return `${pt.x.toFixed(1)}h → ${(pt.y * 100).toFixed(0)}%`;
          },
        },
      },
    },
  };

  const val = (n: number, digits = 2) => (
    <span style={{ color: "#ffde59", fontFamily: "var(--font-lexend), sans-serif" }}>
      {Math.abs(n).toFixed(digits)}
    </span>
  );
  const sign = (n: number) => (n >= 0 ? "+" : "−");

  const sliderRow = (
    label: string,
    value: number,
    set: (n: number) => void,
    min: number,
    max: number,
    stepv: number,
    digits: number
  ) => (
    <div className="flex items-center gap-4">
      <span style={{ fontSize: 15, fontStyle: "italic", fontFamily: "Georgia, serif", minWidth: 16, color: "#ffde59" }}>{label}</span>
      <span className="text-sm font-medium tabular-nums" style={{ minWidth: 46, color: "#ffde59" }}>{value.toFixed(digits)}</span>
      <input
        type="range" min={min} max={max} step={stepv} value={value}
        disabled={fitting}
        onChange={(e) => set(parseFloat(e.target.value))}
        className="flex-1"
        style={{ accentColor: "#ffde59", cursor: fitting ? "not-allowed" : "pointer", opacity: fitting ? 0.4 : 1 }}
      />
    </div>
  );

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
            <h1 className="text-2xl font-bold" style={{ color: "#ffde59" }}>Logistic Regression</h1>
            <p className="text-sm font-light" style={{ color: "#999" }}>
              Fit an S-curve that turns <span style={{ color: "#ffde59" }}>hours studied</span> into a <span style={{ color: "#ffde59" }}>probability of passing</span> — then let gradient descent find the best fit
            </p>
          </div>
          <div className="text-xs px-3 py-1 rounded-full font-medium" style={{ background: "#525252", color: "#ffde59", border: "1px solid #e6c73a" }}>
            Classification Demo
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

            {/* Formula */}
            <div className="px-5 py-4 flex flex-col gap-2" style={{ borderBottom: "1px solid #4a4a4a" }}>
              <span className="text-sm font-semibold">The model</span>
              <span className="text-center py-1" style={{ fontSize: 17, fontStyle: "italic", fontFamily: "Georgia, serif" }}>
                p = σ({val(w)}·x {sign(b)} {val(b)})
              </span>
              <p className="text-xs font-light leading-relaxed" style={{ color: "#777" }}>
                σ squashes any number into 0–1. The <span style={{ color: "#c084fc" }}>purple boundary</span> is where p = 0.5 — pass on one side, fail on the other.
              </p>
            </div>

            {/* Sliders */}
            <div className="px-6 py-5 flex flex-col gap-5" style={{ borderBottom: "1px solid #4a4a4a" }}>
              <span className="text-sm font-semibold">Tune by hand</span>
              {sliderRow("w", w, setW, -2, 4, 0.05, 2)}
              {sliderRow("b", b, setB, -25, 10, 0.1, 1)}
              <p className="text-xs font-light leading-relaxed" style={{ color: "#777" }}>
                <span style={{ color: "#ffde59" }}>w</span> sets how sharp the S is; <span style={{ color: "#ffde59" }}>b</span> slides it left/right.
              </p>
            </div>

            {/* Fit with gradient descent */}
            <div className="px-6 py-5 flex flex-col gap-3" style={{ borderBottom: "1px solid #4a4a4a" }}>
              <button
                onClick={fitting ? () => setFitting(false) : startFit}
                className="w-full py-2.5 rounded-lg font-semibold text-sm transition-all"
                style={{ background: fitting ? "#e6c73a" : "#ffde59", color: "#1a1a1a", cursor: "pointer" }}
              >
                {fitting ? `Fitting… (step ${fitStep})` : "Fit with gradient descent"}
              </button>
              <div className="grid grid-cols-2 gap-2 text-center">
                <div className="rounded-lg py-2" style={{ background: "rgba(255,222,89,0.08)", border: "1px solid rgba(255,222,89,0.35)" }}>
                  <div className="text-xs font-light" style={{ color: "#888" }}>log loss</div>
                  <div className="text-base font-bold tabular-nums" style={{ color: "#ffde59" }}>{loss.toFixed(3)}</div>
                </div>
                <div className="rounded-lg py-2" style={{ background: "#2e2e2e" }}>
                  <div className="text-xs font-light" style={{ color: "#888" }}>accuracy</div>
                  <div className="text-base font-bold tabular-nums" style={{ color: "#f5f5f5" }}>{(accuracy * 100).toFixed(0)}%</div>
                </div>
              </div>
              <p className="text-xs font-light leading-relaxed" style={{ color: "#777" }}>
                Fitting just runs <Link href="/gradient-descent" style={{ color: "#ffde59" }}>gradient descent</Link> to minimise the log loss — the same downhill stepping, now on w and b at once.
              </p>
            </div>

            {/* Predict */}
            <div className="px-6 py-5 flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full" style={{ background: "#5b9cff" }} />
                <span className="text-sm font-semibold">Predict a student</span>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-sm font-light" style={{ color: "#aaa", whiteSpace: "nowrap" }}>hours</span>
                <input
                  type="number" placeholder="e.g. 5.5" value={predX}
                  onChange={(e) => setPredX(e.target.value)}
                  className="flex-1 rounded-lg px-3 py-2 text-sm outline-none"
                  style={{ background: "#2e2e2e", color: "#f5f5f5", border: "1px solid #555" }}
                />
              </div>
              {predProb !== null ? (
                <div className="rounded-lg px-4 py-3 flex items-center justify-between" style={{ background: "rgba(91,156,255,0.1)", border: "1px solid rgba(91,156,255,0.35)" }}>
                  <span className="text-sm font-light" style={{ color: "#a9caff" }}>
                    {predProb >= 0.5 ? "Likely pass" : "Likely fail"}
                  </span>
                  <span className="text-base font-semibold tabular-nums" style={{ color: "#5b9cff" }}>{(predProb * 100).toFixed(0)}%</span>
                </div>
              ) : (
                <p className="text-xs font-light" style={{ color: "#555" }}>Enter hours to get a probability.</p>
              )}
            </div>

            {/* Add data / reset */}
            <div className="px-6 py-4 flex flex-col gap-3" style={{ borderTop: "1px solid #4a4a4a" }}>
              <span className="text-xs font-semibold" style={{ color: "#aaa" }}>Click the chart to add a…</span>
              <div className="flex gap-2">
                <button
                  onClick={() => setAddClass(1)}
                  className="flex-1 py-1.5 rounded-lg text-xs font-medium transition-all"
                  style={{ background: addClass === 1 ? PASS : "#525252", color: addClass === 1 ? "#1a1a1a" : "#ccc", cursor: "pointer" }}
                >
                  Pass
                </button>
                <button
                  onClick={() => setAddClass(0)}
                  className="flex-1 py-1.5 rounded-lg text-xs font-medium transition-all"
                  style={{ background: addClass === 0 ? FAIL : "#525252", color: addClass === 0 ? "#1a1a1a" : "#ccc", cursor: "pointer" }}
                >
                  Fail
                </button>
                <button
                  onClick={resetData}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium transition-all"
                  style={{ background: "#525252", color: "#ccc", border: "1px solid #666", cursor: "pointer" }}
                >
                  Reset
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
