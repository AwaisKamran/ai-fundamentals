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
      </div>
    </main>
  );
}
