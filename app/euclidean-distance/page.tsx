"use client";

import { useState } from "react";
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

const A_COLOR = "#ff6b6b"; // Chad — cool kid
const B_COLOR = "#5b9cff"; // Sheldon — nerdy kid
const ACCENT = "#ffde59";

const num = (n: number, digits = 1) => (
  <span style={{ color: "#ffde59", fontStyle: "normal", fontFamily: "var(--font-lexend), sans-serif" }}>
    {parseFloat(n.toFixed(digits))}
  </span>
);

const stepStyle: React.CSSProperties = {
  color: "#f5f5f5",
  fontStyle: "italic",
  fontFamily: "Georgia, serif",
  fontWeight: 400,
  fontSize: 16,
};

export default function EuclideanDistance() {
  const [pointA, setPointA] = useState({ x: 20, y: 4 });
  const [pointB, setPointB] = useState({ x: 3, y: 22 });
  const [moving, setMoving] = useState<"A" | "B">("B");
  const [showManhattan, setShowManhattan] = useState(false);

  const dx = pointB.x - pointA.x;
  const dy = pointB.y - pointA.y;
  const euclidean = Math.hypot(dx, dy);
  const manhattan = Math.abs(dx) + Math.abs(dy);
  const corner = { x: pointB.x, y: pointA.y };

  const chartData = {
    datasets: [
      {
        type: "line" as const,
        label: "Euclidean — straight line",
        data: [pointA, pointB],
        borderColor: "#ffde59",
        borderWidth: 3,
        pointRadius: 0,
        tension: 0,
        backgroundColor: "transparent",
      },
      ...(showManhattan
        ? [{
            type: "line" as const,
            label: "Manhattan — city blocks",
            data: [pointA, corner, pointB],
            borderColor: "#34d399",
            borderWidth: 2.5,
            borderDash: [7, 5],
            pointRadius: 0,
            tension: 0,
            backgroundColor: "transparent",
          }]
        : [{
            type: "line" as const,
            label: "_legs",
            data: [pointA, corner, pointB],
            borderColor: "rgba(255,255,255,0.35)",
            borderWidth: 1.5,
            borderDash: [5, 5],
            pointRadius: 0,
            tension: 0,
            backgroundColor: "transparent",
          }]),
      {
        type: "scatter" as const,
        label: "Chad",
        data: [pointA],
        backgroundColor: A_COLOR,
        pointRadius: 9,
        pointHoverRadius: 11,
        borderColor: moving === "A" ? "#ffde59" : "rgba(255,255,255,0.7)",
        borderWidth: moving === "A" ? 3 : 1.5,
      },
      {
        type: "scatter" as const,
        label: "Sheldon",
        data: [pointB],
        backgroundColor: B_COLOR,
        pointRadius: 9,
        pointHoverRadius: 11,
        borderColor: moving === "B" ? "#ffde59" : "rgba(255,255,255,0.7)",
        borderWidth: moving === "B" ? 3 : 1.5,
      },
    ],
  };

  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    animation: { duration: 0 },
    onClick: (event: ChartEvent, _elements: unknown[], chart: ChartJS) => {
      if (event.x == null || event.y == null) return;
      const x = chart.scales.x.getValueForPixel(event.x);
      const y = chart.scales.y.getValueForPixel(event.y);
      if (x === undefined || y === undefined) return;
      const point = { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
      if (moving === "A") setPointA(point);
      else setPointB(point);
    },
    scales: {
      x: {
        type: "linear" as const,
        min: 0, max: 25,
        title: { display: true, text: "hours partying per week", color: "#ffde59", font: { size: 13 } },
        ticks: { color: "#d4d4d4" },
        grid: { color: "rgba(255,255,255,0.07)" },
      },
      y: {
        type: "linear" as const,
        min: 0, max: 25,
        title: { display: true, text: "hours studying per week", color: "#ffde59", font: { size: 13 } },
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
          item.dataset.label === "Chad" || item.dataset.label === "Sheldon",
        callbacks: {
          label: (ctx: { raw: unknown; dataset: { label?: string } }) => {
            const pt = ctx.raw as { x: number; y: number };
            return `${ctx.dataset.label} (${pt.x}, ${pt.y})`;
          },
        },
      },
    },
  };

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
            <h1 className="text-2xl font-bold" style={{ color: "#ffde59" }}>Euclidean Distance</h1>
            <p className="text-sm font-light" style={{ color: "#999" }}>
              Click the chart to move <span style={{ color: A_COLOR }}>Chad</span> or <span style={{ color: B_COLOR }}>Sheldon</span> — the distance is just Pythagoras
            </p>
          </div>
          <div className="text-xs px-3 py-1 rounded-full font-medium" style={{ background: "#525252", color: "#ffde59", border: "1px solid #e6c73a" }}>
            Distance Demo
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

            {/* Which point moves */}
            <div className="px-5 py-4 flex flex-col gap-3" style={{ borderBottom: "1px solid #4a4a4a" }}>
              <span className="text-sm font-semibold">Click moves…</span>
              <div className="flex rounded-lg overflow-hidden" style={{ border: "1px solid #555" }}>
                {(["A", "B"] as const).map((which) => (
                  <button
                    key={which}
                    onClick={() => setMoving(which)}
                    className="flex-1 py-2 text-xs font-medium transition-all"
                    style={{
                      background: moving === which ? "#525252" : "transparent",
                      color: moving === which ? (which === "A" ? A_COLOR : B_COLOR) : "#666",
                      cursor: "pointer",
                    }}
                  >
                    {which === "A" ? "Chad" : "Sheldon"}
                  </button>
                ))}
              </div>
              <div className="flex flex-col gap-1 text-sm font-light" style={{ color: "#aaa" }}>
                <span className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ background: A_COLOR }} />
                  Chad (x₁, y₁) = ({pointA.x}, {pointA.y})
                </span>
                <span className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ background: B_COLOR }} />
                  Sheldon (x₂, y₂) = ({pointB.x}, {pointB.y})
                </span>
              </div>
            </div>

            {/* Step-by-step computation */}
            <div className="px-6 py-5 flex flex-col gap-4" style={{ borderBottom: "1px solid #4a4a4a" }}>
              <span className="text-sm font-semibold">Step by step</span>
              <div className="flex flex-col gap-3">
                <span style={stepStyle}>
                  Δx = x₂ − x₁ = {num(pointB.x)} − {num(pointA.x)} = {num(dx)}
                </span>
                <span style={stepStyle}>
                  Δy = y₂ − y₁ = {num(pointB.y)} − {num(pointA.y)} = {num(dy)}
                </span>
                <span style={stepStyle}>
                  Δx² + Δy² = {num(dx * dx)} + {num(dy * dy)} = {num(dx * dx + dy * dy)}
                </span>
                <span style={stepStyle}>
                  d = √{num(dx * dx + dy * dy)}
                </span>
              </div>
              <div
                className="rounded-lg px-4 py-3 flex items-center justify-between"
                style={{ background: "rgba(255,222,89,0.08)", border: "1px solid rgba(255,222,89,0.4)" }}
              >
                <span className="text-sm font-light" style={{ color: "#ccc" }}>Euclidean distance</span>
                <span className="text-xl font-bold tabular-nums" style={{ color: "#ffde59" }}>{euclidean.toFixed(2)}</span>
              </div>
              <p className="text-xs font-light leading-relaxed" style={{ color: "#777" }}>
                The dashed legs and the yellow line form a right triangle — the distance is the hypotenuse, so this is just the Pythagorean theorem.
              </p>
            </div>

            {/* Manhattan comparison */}
            <div className="px-6 py-5 flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">Manhattan distance</span>
                <button
                  onClick={() => setShowManhattan((v) => !v)}
                  className="text-xs font-medium px-3 py-1.5 rounded-lg transition-all"
                  style={{
                    background: showManhattan ? "#34d399" : "#525252",
                    color: showManhattan ? "#1a1a1a" : "#ccc",
                    border: showManhattan ? "1px solid #34d399" : "1px solid #666",
                    cursor: "pointer",
                  }}
                >
                  {showManhattan ? "Shown" : "Show"}
                </button>
              </div>
              {showManhattan ? (
                <>
                  <span style={stepStyle}>
                    |Δx| + |Δy| = {num(Math.abs(dx))} + {num(Math.abs(dy))}
                  </span>
                  <div
                    className="rounded-lg px-4 py-3 flex items-center justify-between"
                    style={{ background: "rgba(52,211,153,0.08)", border: "1px solid rgba(52,211,153,0.4)" }}
                  >
                    <span className="text-sm font-light" style={{ color: "#ccc" }}>Manhattan distance</span>
                    <span className="text-xl font-bold tabular-nums" style={{ color: "#34d399" }}>{manhattan.toFixed(2)}</span>
                  </div>
                  <p className="text-xs font-light leading-relaxed" style={{ color: "#777" }}>
                    Walking the grid instead of cutting across — always ≥ the straight line. The dashed green path is exactly the triangle&apos;s two legs.
                  </p>
                </>
              ) : (
                <p className="text-xs font-light" style={{ color: "#555" }}>
                  Compare with the &quot;city block&quot; way of measuring: |Δx| + |Δy|.
                </p>
              )}
            </div>
          </div>
        </div>

        {/* ——— Scenario: which crowd is yours? ——— */}
        <section className="flex flex-col gap-4 pb-8">
          <div className="flex flex-col gap-2 pt-6" style={{ borderTop: "1px solid #5a5a5a" }}>
            <h2 className="text-xl font-bold" style={{ color: ACCENT }}>
              Scenario: which crowd is yours?
            </h2>
            <p className="text-sm font-light leading-relaxed" style={{ color: "#999", maxWidth: 760 }}>
              Twelve people stand on a height ruler — six <span style={{ color: B_COLOR }}>teenagers</span> and six{" "}
              <span style={{ color: A_COLOR }}>twenty-somethings</span>. Enter your height and the Euclidean distance from you to{" "}
              <span className="font-medium" style={{ color: "#ccc" }}>every</span>{" "}
              datapoint is computed — with a single feature it collapses to d = √((Δheight)²) — then the two crowds are
              compared: whichever group&apos;s members sit closer to you on average claims you.
            </p>
          </div>
          <HeightCrowd />
        </section>
      </div>
    </main>
  );
}

/* ————————————————— Height crowd (nearest-neighbors) demo ————————————————— */

type Person = {
  name: string;
  age: number;
  height: number; // cm
  group: "teen" | "adult";
};

const PEOPLE: Person[] = [
  { name: "Milo", age: 13, height: 148, group: "teen" },
  { name: "Bart", age: 14, height: 155, group: "teen" },
  { name: "Tina", age: 15, height: 159, group: "teen" },
  { name: "Priya", age: 26, height: 161, group: "adult" },
  { name: "Lisa", age: 16, height: 163, group: "teen" },
  { name: "Grace", age: 23, height: 166, group: "adult" },
  { name: "Jay", age: 17, height: 168, group: "teen" },
  { name: "Omar", age: 31, height: 170, group: "adult" },
  { name: "Nadia", age: 19, height: 172, group: "teen" },
  { name: "Wanda", age: 28, height: 176, group: "adult" },
  { name: "Rosa", age: 24, height: 182, group: "adult" },
  { name: "Hank", age: 45, height: 188, group: "adult" },
];

const TEEN_COLOR = B_COLOR;
const ADULT_COLOR = A_COLOR;

const RULER = { w: 860, h: 310, padL: 34, padR: 30, axisY: 248, topY: 46, minH: 140, maxH: 195 };
const PX_PER_CM = (RULER.w - RULER.padL - RULER.padR) / (RULER.maxH - RULER.minH);
const xOf = (h: number) => RULER.padL + (h - RULER.minH) * PX_PER_CM;
const TICKS = [140, 150, 160, 170, 180, 190];

const fmtH = (n: number) => String(Math.round(n * 10) / 10);
const fmtFt = (cm: number) => {
  const totalIn = cm / 2.54;
  let ft = Math.floor(totalIn / 12);
  let inch = Math.round(totalIn % 12);
  if (inch === 12) {
    ft += 1;
    inch = 0;
  }
  return `${ft}′${inch}″`;
};
const groupColor = (p: Person) => (p.group === "teen" ? TEEN_COLOR : ADULT_COLOR);

function HeightCrowd() {
  const [height, setHeight] = useState(165);
  const [hovered, setHovered] = useState<string | null>(null);

  const ranked = PEOPLE.map((p) => ({ ...p, d: Math.abs(height - p.height) })).sort(
    (a, b) => a.d - b.d || a.height - b.height
  );
  const avgOf = (g: Person["group"]) => {
    const members = ranked.filter((p) => p.group === g);
    return members.reduce((s, p) => s + p.d, 0) / members.length;
  };
  const teenAvg = avgOf("teen");
  const adultAvg = avgOf("adult");
  const teensWin = teenAvg < adultAvg;
  const closest = ranked[0];

  const clamped = Math.min(RULER.maxH, Math.max(RULER.minH, height));
  const xYou = xOf(clamped);
  const hovInfo = ranked.find((p) => p.name === hovered);

  return (
    <div className="flex flex-col lg:flex-row gap-6">
      {/* The height ruler */}
      <div className="flex-1 rounded-xl p-4 flex flex-col justify-center" style={{ background: "#4a4a4a", border: "1px solid #5a5a5a" }}>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 px-1 pb-2 text-xs font-light" style={{ color: "#ccc" }}>
          <span className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full" style={{ background: TEEN_COLOR }} />
            Teenagers (13–19)
          </span>
          <span className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full" style={{ background: ADULT_COLOR }} />
            Twenties &amp; up (20+)
          </span>
          <span className="flex items-center gap-2">
            <span style={{ width: 14, height: 2, background: ACCENT, display: "inline-block" }} />
            You
          </span>
        </div>

        <svg
          viewBox={`0 0 ${RULER.w} ${RULER.h}`}
          style={{ width: "100%", height: "auto", display: "block" }}
          role="img"
          aria-label={`Height ruler with 12 people and a distance arc from your height of ${fmtH(height)} cm to every person`}
        >
          {/* ruler grid + axis */}
          {TICKS.map((t) => (
            <g key={t}>
              <line x1={xOf(t)} y1={RULER.topY} x2={xOf(t)} y2={RULER.axisY} stroke="rgba(255,255,255,0.06)" strokeWidth={1} />
              <text x={xOf(t)} y={RULER.axisY + 20} textAnchor="middle" fontSize={11} fill="#999">
                {t}
              </text>
            </g>
          ))}
          <line
            x1={RULER.padL - 10}
            y1={RULER.axisY}
            x2={RULER.w - RULER.padR + 10}
            y2={RULER.axisY}
            stroke="rgba(255,255,255,0.28)"
            strokeWidth={1}
          />
          <text x={RULER.w / 2} y={RULER.h - 14} textAnchor="middle" fontSize={12} fill={ACCENT}>
            height (cm)
          </text>

          {/* measuring arcs — one per person, colored by crowd, nested by closeness rank */}
          {ranked.map((p, i) => {
            const xP = xOf(p.height);
            const span = Math.abs(xP - xYou);
            if (span < 6) {
              return (
                <text key={p.name} x={xP + 12} y={RULER.axisY - 22} fontSize={10.5} fill="#d4d4d4">
                  {p.d.toFixed(1)}
                </text>
              );
            }
            const rx = span / 2;
            // rank-laddered height: the i-th closest arc peaks in its own 10px band, so labels never stack
            const ry = Math.min(24 + i * 10, Math.max(14 + i * 10, rx));
            const x1 = Math.min(xYou, xP);
            const x2 = Math.max(xYou, xP);
            const labelX = (x1 + x2) / 2 + (rx < 24 ? (xP > xYou ? 10 : -10) : 0);
            return (
              <g key={p.name}>
                <path
                  d={`M ${x1} ${RULER.axisY} A ${rx} ${ry} 0 0 1 ${x2} ${RULER.axisY}`}
                  fill="none"
                  stroke={groupColor(p)}
                  strokeWidth={1.5}
                  opacity={hovered ? (hovered === p.name ? 1 : 0.2) : 0.7}
                />
                <text x={labelX} y={RULER.axisY - ry - 6} textAnchor="middle" fontSize={10.5} fill="#d4d4d4">
                  {p.d.toFixed(1)}
                </text>
              </g>
            );
          })}

          {/* you */}
          <text
            x={xYou > RULER.w - 170 ? xYou - 8 : xYou + 8}
            y={RULER.topY - 20}
            textAnchor={xYou > RULER.w - 170 ? "end" : "start"}
            fontSize={12}
            fontWeight={700}
            fill={ACCENT}
          >
            You · {fmtH(height)} cm ({fmtFt(height)})
          </text>
          <line x1={xYou} y1={RULER.topY - 14} x2={xYou} y2={RULER.axisY + 10} stroke={ACCENT} strokeWidth={2} />

          {/* the twelve people */}
          {ranked.map((p) => {
            const xP = xOf(p.height);
            const hov = hovered === p.name;
            return (
              <g key={p.name}>
                <circle cx={xP} cy={RULER.axisY} r={9} fill={groupColor(p)} stroke={hov ? "#fff" : "#4a4a4a"} strokeWidth={2} />
                <text
                  x={xP}
                  y={RULER.axisY + 3.5}
                  textAnchor="middle"
                  fontSize={9.5}
                  fontWeight={700}
                  fill="#1f1f1f"
                  pointerEvents="none"
                >
                  {p.name[0]}
                </text>
                <circle
                  cx={xP}
                  cy={RULER.axisY}
                  r={16}
                  fill="transparent"
                  tabIndex={0}
                  style={{ cursor: "pointer", outline: "none" }}
                  onMouseEnter={() => setHovered(p.name)}
                  onMouseLeave={() => setHovered(null)}
                  onFocus={() => setHovered(p.name)}
                  onBlur={() => setHovered(null)}
                >
                  <title>{`${p.name}, ${p.age} — ${p.height} cm (${fmtFt(p.height)})`}</title>
                </circle>
              </g>
            );
          })}

          {/* tooltip */}
          {hovInfo && (
            <g pointerEvents="none">
              <rect
                x={Math.min(Math.max(xOf(hovInfo.height) - 92, 8), RULER.w - 192)}
                y={RULER.axisY - 112}
                width={184}
                height={64}
                rx={8}
                fill="#2a2a2a"
                stroke={ACCENT}
                strokeWidth={1}
              />
              <text
                x={Math.min(Math.max(xOf(hovInfo.height) - 92, 8), RULER.w - 192) + 12}
                y={RULER.axisY - 93}
                fontSize={12}
                fontWeight={700}
                fill={ACCENT}
              >
                {hovInfo.name} · {hovInfo.age} yrs
              </text>
              <text
                x={Math.min(Math.max(xOf(hovInfo.height) - 92, 8), RULER.w - 192) + 12}
                y={RULER.axisY - 76}
                fontSize={11.5}
                fill="#f5f5f5"
              >
                {hovInfo.height} cm ({fmtFt(hovInfo.height)})
              </text>
              <text
                x={Math.min(Math.max(xOf(hovInfo.height) - 92, 8), RULER.w - 192) + 12}
                y={RULER.axisY - 60}
                fontSize={11.5}
                fill="#f5f5f5"
              >
                d = √(({fmtH(height)} − {hovInfo.height})²) = {hovInfo.d.toFixed(1)}
              </text>
            </g>
          )}
        </svg>

        <p className="text-xs font-light px-1 pt-2" style={{ color: "#777" }}>
          Every arc measures one Euclidean distance — blue arcs reach the teenagers, red arcs the twenty-somethings, and the
          closest person gets the lowest arc. The crowd sitting closer to you on average claims you. Hover or tab onto a person
          for the full computation.
        </p>
      </div>

      {/* Controls + verdict panel */}
      <div className="rounded-xl flex flex-col overflow-hidden" style={{ background: "#383838", border: "1px solid #5a5a5a", width: "100%", maxWidth: 340 }}>
        {/* height input */}
        <div className="px-5 py-4 flex flex-col gap-3" style={{ borderBottom: "1px solid #4a4a4a" }}>
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold">Your height</span>
            <span className="text-base font-bold tabular-nums" style={{ color: ACCENT }}>
              {fmtH(height)} cm <span className="text-xs font-medium" style={{ color: "#aaa" }}>({fmtFt(height)})</span>
            </span>
          </div>
          <input
            type="range"
            min={RULER.minH}
            max={RULER.maxH}
            step={0.5}
            value={clamped}
            onChange={(e) => setHeight(e.target.valueAsNumber)}
            style={{ accentColor: ACCENT, cursor: "pointer" }}
          />
          <input
            type="number"
            min={RULER.minH}
            max={RULER.maxH}
            step={0.5}
            value={height}
            onChange={(e) => {
              const v = e.target.valueAsNumber;
              if (!Number.isNaN(v)) setHeight(v);
            }}
            onBlur={() => setHeight(clamped)}
            className="w-full rounded-lg px-3 py-2 text-sm"
            style={{ background: "#2a2a2a", border: "1px solid #555", color: "#f5f5f5" }}
            aria-label="Your height in centimeters"
          />
        </div>

        {/* verdict */}
        <div className="px-5 py-4 flex flex-col gap-3" style={{ borderBottom: "1px solid #4a4a4a" }}>
          <span className="text-sm font-semibold">The verdict</span>
          <div
            className="rounded-lg px-4 py-3 flex items-center gap-3"
            style={{
              background: teensWin ? "rgba(91,156,255,0.10)" : "rgba(255,107,107,0.10)",
              border: `1px solid ${teensWin ? "rgba(91,156,255,0.5)" : "rgba(255,107,107,0.5)"}`,
            }}
          >
            <span style={{ fontSize: 26 }}>{teensWin ? "🎒" : "☕"}</span>
            <div className="flex flex-col">
              <span className="text-sm font-bold" style={{ color: teensWin ? TEEN_COLOR : ADULT_COLOR }}>
                {teensWin ? "You hang with the teenagers" : "You're with the twenty-somethings"}
              </span>
              <span className="text-xs font-light" style={{ color: "#aaa" }}>
                on average {Math.min(teenAvg, adultAvg).toFixed(1)} cm away, vs {Math.max(teenAvg, adultAvg).toFixed(1)} cm
              </span>
            </div>
          </div>
          <div className="flex gap-2">
            <div
              className="flex-1 rounded-lg px-3 py-2 flex items-center justify-between"
              style={{ background: "rgba(91,156,255,0.08)", border: "1px solid rgba(91,156,255,0.35)" }}
            >
              <span className="flex items-center gap-1.5 text-xs font-light" style={{ color: "#ccc" }}>
                <span className="w-2 h-2 rounded-full" style={{ background: TEEN_COLOR }} />
                Teens · avg d
              </span>
              <span className="text-base font-bold tabular-nums" style={{ color: TEEN_COLOR }}>
                {teenAvg.toFixed(1)}
              </span>
            </div>
            <div
              className="flex-1 rounded-lg px-3 py-2 flex items-center justify-between"
              style={{ background: "rgba(255,107,107,0.08)", border: "1px solid rgba(255,107,107,0.35)" }}
            >
              <span className="flex items-center gap-1.5 text-xs font-light" style={{ color: "#ccc" }}>
                <span className="w-2 h-2 rounded-full" style={{ background: ADULT_COLOR }} />
                20s+ · avg d
              </span>
              <span className="text-base font-bold tabular-nums" style={{ color: ADULT_COLOR }}>
                {adultAvg.toFixed(1)}
              </span>
            </div>
          </div>
          <span style={{ ...stepStyle, fontSize: 14 }}>
            closest: {closest.name} — d = √(({fmtH(height)} − {closest.height})²) = {num(closest.d)}
          </span>
        </div>

        {/* ranked distances — the table view */}
        <div className="px-5 py-4 flex flex-col gap-2">
          <span className="text-sm font-semibold">All 12 distances, ranked</span>
          <div
            className="flex items-center gap-2 px-2 pb-1 text-[10px] uppercase tracking-wide"
            style={{ color: "#666" }}
          >
            <span className="w-4" />
            <span style={{ width: 8 }} />
            <span className="flex-1">person</span>
            <span className="w-20 text-right">height</span>
            <span className="w-9 text-right">d</span>
          </div>
          <div className="flex flex-col">
            {ranked.map((p, i) => {
              const sel = i === 0;
              return (
                <div
                  key={p.name}
                  className="flex items-center gap-2 px-2 py-1 rounded-md text-xs"
                  style={{
                    background:
                      hovered === p.name
                        ? "rgba(255,255,255,0.08)"
                        : sel
                        ? "rgba(255,222,89,0.07)"
                        : "transparent",
                  }}
                  onMouseEnter={() => setHovered(p.name)}
                  onMouseLeave={() => setHovered(null)}
                >
                  <span className="w-4 text-right tabular-nums" style={{ color: sel ? ACCENT : "#666" }}>
                    {i + 1}
                  </span>
                  <span className="rounded-full" style={{ width: 8, height: 8, background: groupColor(p), flexShrink: 0 }} />
                  <span className="flex-1 font-light" style={{ color: "#ddd" }}>
                    {p.name} <span style={{ color: "#777" }}>· {p.age}</span>
                  </span>
                  <span className="w-20 text-right tabular-nums font-light whitespace-nowrap" style={{ color: "#aaa" }}>
                    {p.height} <span style={{ color: "#777" }}>({fmtFt(p.height)})</span>
                  </span>
                  <span className="w-9 text-right tabular-nums font-medium" style={{ color: sel ? ACCENT : "#888" }}>
                    {p.d.toFixed(1)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
