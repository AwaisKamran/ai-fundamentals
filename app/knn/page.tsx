"use client";

import { useState, useRef, useMemo } from "react";
import Link from "next/link";
import Papa from "papaparse";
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

interface LabeledPoint {
  x: number;
  y: number;
  name?: string;
  label: string;
}

const CLASS_COLORS = ["#ff6b6b", "#5b9cff", "#34d399", "#fbbf24"];

export default function KNN() {
  const [dataPoints, setDataPoints] = useState<LabeledPoint[]>([]);
  const [fileName, setFileName] = useState<string | null>(null);
  const [xLabel, setXLabel] = useState("X");
  const [yLabel, setYLabel] = useState("Y");
  const [error, setError] = useState<string | null>(null);
  const [k, setK] = useState(3);
  const [query, setQuery] = useState<{ x: number; y: number } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const classes = useMemo(
    () => [...new Set(dataPoints.map((p) => p.label))],
    [dataPoints]
  );
  const classColor = (label: string) =>
    CLASS_COLORS[classes.indexOf(label) % CLASS_COLORS.length];

  const effectiveK = Math.min(k, dataPoints.length);

  // The heart of KNN: sort everyone by distance, take the k closest
  const neighbors = useMemo(() => {
    if (!query || !dataPoints.length) return [];
    return dataPoints
      .map((p) => ({ ...p, dist: Math.hypot(p.x - query.x, p.y - query.y) }))
      .sort((a, b) => a.dist - b.dist)
      .slice(0, effectiveK);
  }, [query, dataPoints, effectiveK]);

  const votes = useMemo(() => {
    const counts = new Map<string, number>();
    for (const n of neighbors) counts.set(n.label, (counts.get(n.label) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [neighbors]);

  // Majority vote; on a tie the closest neighbor among tied classes wins
  const predicted = useMemo(() => {
    if (!votes.length) return null;
    const top = votes[0][1];
    const tied = votes.filter(([, c]) => c === top).map(([l]) => l);
    if (tied.length === 1) return tied[0];
    return neighbors.find((n) => tied.includes(n.label))!.label;
  }, [votes, neighbors]);

  const parseCSV = (csv: string, sourceName: string) => {
    Papa.parse(csv, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        const rows = results.data as Record<string, string>[];
        if (!rows.length) { setError("CSV is empty."); return; }
        const keys = Object.keys(rows[0]);
        const numericKeys = keys.filter((kk) => rows.every((r) => r[kk] === "" || !isNaN(parseFloat(r[kk]))));
        const textKeys = keys.filter((kk) => !numericKeys.includes(kk));
        if (numericKeys.length < 2) { setError("CSV must have at least two numeric columns."); return; }
        if (!textKeys.length) { setError("CSV must have a text column with the class label."); return; }
        const [xKey, yKey] = numericKeys;
        const labelKey =
          textKeys.find((kk) => ["class", "label", "category"].includes(kk.toLowerCase())) ??
          textKeys[textKeys.length - 1];
        const nameKey = textKeys.find((kk) => kk !== labelKey);
        const points: LabeledPoint[] = [];
        for (const row of rows) {
          const x = parseFloat(row[xKey]);
          const y = parseFloat(row[yKey]);
          if (!isNaN(x) && !isNaN(y) && row[labelKey])
            points.push({ x, y, label: row[labelKey], name: nameKey ? row[nameKey] : undefined });
        }
        if (!points.length) { setError("No valid labelled rows found."); return; }
        setXLabel(xKey);
        setYLabel(yKey);
        setDataPoints(points);
        setFileName(sourceName);
        setQuery(null);
      },
      error: () => setError("Failed to parse CSV."),
    });
  };

  const handleFile = (file: File) => {
    setError(null);
    const reader = new FileReader();
    reader.onload = (e) => parseCSV(e.target?.result as string, file.name);
    reader.readAsText(file);
  };
  const loadExample = async () => {
    setError(null);
    const res = await fetch("/examples/knn-kids.csv");
    if (!res.ok) { setError("Could not load example file."); return; }
    parseCSV(await res.text(), "knn-kids.csv");
  };
  const onFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (file) handleFile(file);
  };
  const onDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0]; if (file) handleFile(file);
  };

  const bounds = useMemo(() => {
    if (!dataPoints.length) return { xMin: 0, xMax: 10, yMin: 0, yMax: 10 };
    const xs = dataPoints.map((p) => p.x);
    const ys = dataPoints.map((p) => p.y);
    const padX = (Math.max(...xs) - Math.min(...xs)) * 0.15 || 1;
    const padY = (Math.max(...ys) - Math.min(...ys)) * 0.12 || 1;
    return {
      xMin: Math.min(...xs) - padX,
      xMax: Math.max(...xs) + padX,
      yMin: Math.min(...ys) - padY,
      yMax: Math.max(...ys) + padY,
    };
  }, [dataPoints]);

  // Dashed circle through the kth neighbor — "everyone inside this circle votes"
  const circlePoints = useMemo(() => {
    if (!query || !neighbors.length) return [];
    const r = neighbors[neighbors.length - 1].dist;
    return Array.from({ length: 81 }, (_, i) => {
      const t = (i / 80) * Math.PI * 2;
      return { x: query.x + r * Math.cos(t), y: query.y + r * Math.sin(t) };
    });
  }, [query, neighbors]);

  const chartData = {
    datasets: [
      ...classes.map((label) => ({
        type: "scatter" as const,
        label,
        data: dataPoints.filter((p) => p.label === label),
        backgroundColor: classColor(label),
        pointRadius: 6,
        pointHoverRadius: 8,
        borderColor: "rgba(255,255,255,0.7)",
        borderWidth: 1,
      })),
      ...(neighbors.length
        ? [{
            type: "scatter" as const,
            label: "_neighbors",
            data: neighbors,
            backgroundColor: "transparent",
            pointRadius: 11,
            pointHoverRadius: 11,
            borderColor: "#ffde59",
            borderWidth: 2.5,
          }]
        : []),
      ...neighbors.map((n, i) => ({
        type: "line" as const,
        label: `_link${i}`,
        data: [{ x: query!.x, y: query!.y }, { x: n.x, y: n.y }],
        borderColor: "rgba(255, 222, 89, 0.5)",
        borderWidth: 1.5,
        borderDash: [4, 4],
        pointRadius: 0,
        tension: 0,
        backgroundColor: "transparent",
      })),
      ...(circlePoints.length
        ? [{
            type: "line" as const,
            label: "_circle",
            data: circlePoints,
            borderColor: "rgba(255, 222, 89, 0.35)",
            borderWidth: 1.5,
            borderDash: [6, 5],
            pointRadius: 0,
            tension: 0,
            backgroundColor: "transparent",
          }]
        : []),
      ...(query
        ? [{
            type: "scatter" as const,
            label: "New kid",
            data: [query],
            backgroundColor: predicted ? classColor(predicted) : "#22c55e",
            pointRadius: 10,
            pointHoverRadius: 12,
            pointStyle: "rectRot" as const,
            borderColor: "#f5f5f5",
            borderWidth: 2.5,
          }]
        : []),
    ],
  };

  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    animation: { duration: 0 },
    onClick: (event: ChartEvent, _elements: unknown[], chart: ChartJS) => {
      if (!dataPoints.length || event.x == null || event.y == null) return;
      const x = chart.scales.x.getValueForPixel(event.x);
      const y = chart.scales.y.getValueForPixel(event.y);
      if (x !== undefined && y !== undefined) setQuery({ x, y });
    },
    scales: {
      x: {
        type: "linear" as const,
        min: bounds.xMin, max: bounds.xMax,
        title: { display: true, text: xLabel, color: "#ffde59", font: { size: 13 } },
        ticks: { color: "#d4d4d4" },
        grid: { color: "rgba(255,255,255,0.07)" },
      },
      y: {
        type: "linear" as const,
        min: bounds.yMin, max: bounds.yMax,
        title: { display: true, text: yLabel, color: "#ffde59", font: { size: 13 } },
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
          label: (ctx: { raw: unknown; dataset: { label?: string } }) => {
            const pt = ctx.raw as LabeledPoint;
            if (pt.name) return `${pt.name} — ${pt.label} (${pt.x}, ${pt.y})`;
            if (typeof pt.x === "number" && typeof pt.y === "number")
              return `(${pt.x.toFixed(1)}, ${pt.y.toFixed(1)})`;
            return "";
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
            <h1 className="text-2xl font-bold" style={{ color: "#ffde59" }}>K-Nearest Neighbours</h1>
            <p className="text-sm font-light" style={{ color: "#999" }}>
              {dataPoints.length > 0
                ? <>Click anywhere on the chart to drop a <span style={{ color: "#ffde59" }}>new kid</span> — the {effectiveK} closest kids vote on their class</>
                : "Upload labelled data · place a new point · let the neighbours vote"}
            </p>
          </div>
          <div className="text-xs px-3 py-1 rounded-full font-medium" style={{ background: "#525252", color: "#ffde59", border: "1px solid #e6c73a" }}>
            Classification Demo
          </div>
        </div>
      </header>

      <div className="flex-1 max-w-6xl w-full mx-auto px-8 py-6 flex flex-col gap-6">
        {/* Upload */}
        <div className="rounded-xl p-5 flex flex-col sm:flex-row items-center gap-4" style={{ background: "#4a4a4a", border: "1px solid #5a5a5a" }}>
          <div
            className="flex-1 rounded-lg border-2 border-dashed flex flex-col items-center justify-center py-5 cursor-pointer"
            style={{ borderColor: "#e6c73a" }}
            onClick={() => fileInputRef.current?.click()}
            onDrop={onDrop}
            onDragOver={(e) => e.preventDefault()}
          >
            <svg className="mb-2 opacity-60" width="28" height="28" fill="none" stroke="#ffde59" strokeWidth="1.5" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5m-13.5-9L12 3m0 0 4.5 4.5M12 3v13.5" />
            </svg>
            <span className="text-sm" style={{ color: "#d4d4d4" }}>
              {fileName ? <span style={{ color: "#ffde59" }}>{fileName}</span> : <><span style={{ color: "#ffde59" }}>Click to upload</span> or drag & drop CSV</>}
            </span>
            <span className="text-xs mt-1 font-light" style={{ color: "#777" }}>Columns: two numeric features + class (+ optional name)</span>
            <input ref={fileInputRef} type="file" accept=".csv" className="hidden" onChange={onFileChange} />
          </div>

          <div className="flex flex-col items-center justify-center gap-2">
            <div className="text-xs font-light" style={{ color: "#666" }}>or</div>
            <button
              onClick={loadExample}
              className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all"
              style={{ background: "#525252", color: "#ffde59", border: "1px solid #e6c73a" }}
              onMouseEnter={(e) => (e.currentTarget.style.background = "#5e5e5e")}
              onMouseLeave={(e) => (e.currentTarget.style.background = "#525252")}
            >
              <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
              </svg>
              Load Example
            </button>
          </div>

          {dataPoints.length > 0 && (
            <div className="flex flex-col gap-1 text-sm px-4 py-3 rounded-lg" style={{ background: "#525252", minWidth: 140 }}>
              <span style={{ color: "#ffde59", fontWeight: 600 }}>{dataPoints.length} kids loaded</span>
              {classes.map((label) => (
                <span key={label} className="flex items-center gap-2 font-light" style={{ color: "#aaa" }}>
                  <span className="w-2.5 h-2.5 rounded-full inline-block" style={{ background: classColor(label) }} />
                  {label}: {dataPoints.filter((p) => p.label === label).length}
                </span>
              ))}
            </div>
          )}
        </div>

        {error && (
          <div className="rounded-lg px-4 py-3 text-sm font-light" style={{ background: "#5c2020", border: "1px solid #a83232", color: "#f5c5c5" }}>{error}</div>
        )}

        {/* Chart + Controls */}
        <div className="flex flex-col lg:flex-row gap-6" style={{ minHeight: 400 }}>
          {/* Chart */}
          <div className="flex-1 rounded-xl p-4" style={{ background: "#4a4a4a", border: "1px solid #5a5a5a", minHeight: 380, cursor: dataPoints.length ? "crosshair" : "default" }}>
            {dataPoints.length > 0 ? (
              <Chart type="scatter" data={chartData} options={chartOptions} />
            ) : (
              <div className="h-full flex flex-col items-center justify-center gap-3 opacity-30" style={{ minHeight: 360 }}>
                <svg width="52" height="52" fill="none" stroke="#ffde59" strokeWidth="1.2" viewBox="0 0 24 24">
                  <circle cx="8" cy="8" r="2.2" /><circle cx="5.5" cy="13" r="2.2" /><circle cx="10" cy="13.5" r="2.2" />
                  <circle cx="17" cy="16" r="2.2" /><circle cx="19" cy="11" r="2.2" /><circle cx="14.5" cy="19" r="2.2" />
                </svg>
                <span className="text-sm font-light">Upload a CSV to see the plot</span>
              </div>
            )}
          </div>

          {/* Controls panel */}
          <div className="rounded-xl flex flex-col overflow-hidden" style={{ background: "#383838", border: "1px solid #5a5a5a", width: "100%", maxWidth: 320 }}>

            {/* k slider */}
            <div className="px-6 py-5 flex flex-col gap-4" style={{ borderBottom: "1px solid #4a4a4a" }}>
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">Number of neighbours</span>
                <span
                  className="text-lg font-bold tabular-nums px-2.5 py-0.5 rounded-lg"
                  style={{ background: "#525252", color: "#ffde59" }}
                >
                  k = {k}
                </span>
              </div>
              <input
                type="range" min={1} max={15} step={1} value={k}
                disabled={!dataPoints.length}
                onChange={(e) => setK(parseInt(e.target.value))}
                style={{ accentColor: "#ffde59", cursor: dataPoints.length ? "pointer" : "not-allowed", opacity: dataPoints.length ? 1 : 0.3 }}
              />
              <p className="text-xs font-light" style={{ color: "#777" }}>
                Tip: odd values of k avoid tied votes between two classes.
              </p>
            </div>

            {/* Verdict */}
            <div className="px-6 py-5 flex flex-col gap-4" style={{ borderBottom: "1px solid #4a4a4a" }}>
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full" style={{ background: "#22c55e" }} />
                <span className="text-sm font-semibold">The vote</span>
              </div>
              {query && predicted ? (
                <>
                  <div className="flex flex-col gap-2">
                    {votes.map(([label, count]) => (
                      <div key={label} className="flex items-center gap-3">
                        <span className="w-2.5 h-2.5 rounded-full" style={{ background: classColor(label) }} />
                        <span className="text-sm font-light flex-1" style={{ color: "#ccc" }}>{label}</span>
                        <div className="flex gap-1">
                          {Array.from({ length: count }, (_, i) => (
                            <span key={i} className="w-2 h-4 rounded-sm" style={{ background: classColor(label) }} />
                          ))}
                        </div>
                        <span className="text-sm font-semibold tabular-nums" style={{ minWidth: 20, textAlign: "right" }}>{count}</span>
                      </div>
                    ))}
                  </div>
                  <div
                    className="rounded-lg px-4 py-3 flex items-center justify-between"
                    style={{ background: `${classColor(predicted)}1a`, border: `1px solid ${classColor(predicted)}59` }}
                  >
                    <span className="text-sm font-light" style={{ color: "#ccc" }}>Verdict</span>
                    <span className="text-base font-semibold" style={{ color: classColor(predicted) }}>{predicted}</span>
                  </div>
                  <button
                    onClick={() => setQuery(null)}
                    className="text-xs font-medium py-1.5 rounded-lg transition-all"
                    style={{ background: "#525252", color: "#ccc", border: "1px solid #666", cursor: "pointer" }}
                  >
                    Clear new kid
                  </button>
                </>
              ) : (
                <p className="text-xs font-light" style={{ color: "#555" }}>
                  {dataPoints.length ? "Click anywhere on the chart to place a new kid." : "Upload data first."}
                </p>
              )}
            </div>

            {/* Neighbour list */}
            <div className="px-6 py-5 flex flex-col gap-3">
              <span className="text-sm font-semibold">Nearest neighbours</span>
              {neighbors.length ? (
                <div className="flex flex-col gap-1.5">
                  {neighbors.map((n, i) => (
                    <div key={i} className="flex items-center gap-2.5 text-sm">
                      <span className="text-xs tabular-nums font-light" style={{ color: "#666", minWidth: 16 }}>{i + 1}.</span>
                      <span className="w-2.5 h-2.5 rounded-full" style={{ background: classColor(n.label) }} />
                      <span className="font-light flex-1" style={{ color: "#ccc" }}>{n.name ?? `(${n.x}, ${n.y})`}</span>
                      <span className="text-xs tabular-nums font-light" style={{ color: "#888" }}>d = {n.dist.toFixed(1)}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs font-light" style={{ color: "#555" }}>
                  The k closest kids and their distances will appear here.
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
