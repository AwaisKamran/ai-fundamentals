"use client";

import { useState, useRef, useCallback } from "react";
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

interface DataPoint {
  x: number;
  y: number;
  name?: string;
  outlier?: boolean;
}

type EqType = "linear" | "quadratic" | "cubic";

export default function SupervisedLearning() {
  const [dataPoints, setDataPoints] = useState<DataPoint[]>([]);
  const [showLine, setShowLine] = useState(false);
  const [eqType, setEqType] = useState<EqType>("linear");
  // linear:    y = m·x + c
  // quadratic: y = a·x² + m·x + c
  // cubic:     y = p·x³ + a·x² + m·x + c
  const [p, setP] = useState(0.01);
  const [a, setA] = useState(0.1);
  const [m, setM] = useState(1);
  const [c, setC] = useState(0);
  const [fileName, setFileName] = useState<string | null>(null);
  const [xLabel, setXLabel] = useState<string>("X");
  const [yLabel, setYLabel] = useState<string>("Y");
  const [error, setError] = useState<string | null>(null);
  const [predAge, setPredAge] = useState<string>("");
  const [zoomLevel, setZoomLevel] = useState(1);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const predAgeNum = predAge !== "" ? parseFloat(predAge) : null;
  const evalModel = useCallback(
    (x: number) => {
      if (eqType === "cubic")     return p * x * x * x + a * x * x + m * x + c;
      if (eqType === "quadratic") return a * x * x + m * x + c;
      return m * x + c;
    },
    [eqType, p, a, m, c]
  );
  const predHeight =
    predAgeNum !== null && !isNaN(predAgeNum) && showLine
      ? evalModel(predAgeNum)
      : null;

  const baseExtents = useCallback(() => {
    if (!dataPoints.length) return { xCenter: 0, yCenter: 0, xRange: 2, yRange: 2 };
    const xs = dataPoints.map((p) => p.x);
    const ys = dataPoints.map((p) => p.y);
    return {
      xCenter: (Math.min(...xs) + Math.max(...xs)) / 2,
      yCenter: (Math.min(...ys) + Math.max(...ys)) / 2,
      xRange: (Math.max(...xs) - Math.min(...xs)) * 1.3,
      yRange: (Math.max(...ys) - Math.min(...ys)) * 1.25,
    };
  }, [dataPoints]);

  const axisBounds = useCallback(() => {
    const { xCenter, yCenter, xRange, yRange } = baseExtents();
    const zx = xRange / zoomLevel / 2;
    const zy = yRange / zoomLevel / 2;
    return { xMin: xCenter - zx, xMax: xCenter + zx, yMin: yCenter - zy, yMax: yCenter + zy };
  }, [baseExtents, zoomLevel]);

  // Generate model curve — 2 pts for line, 120 pts for curve
  const modelPoints = useCallback((): DataPoint[] => {
    if (!dataPoints.length) return [];
    const { xMin, xMax } = axisBounds();
    if (eqType === "linear") {
      return [{ x: xMin, y: evalModel(xMin) }, { x: xMax, y: evalModel(xMax) }];
    }
    const steps = 120;
    const dx = (xMax - xMin) / steps;
    return Array.from({ length: steps + 1 }, (_, i) => {
      const x = xMin + i * dx;
      return { x, y: evalModel(x) };
    });
  }, [dataPoints, axisBounds, eqType, evalModel]);

  const parseCSV = (csv: string, sourceName: string) => {
    Papa.parse(csv, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        const rows = results.data as Record<string, string>[];
        if (!rows.length) { setError("CSV is empty."); return; }
        const keys = Object.keys(rows[0]);
        const numericKeys = keys.filter((k) => rows.some((r) => !isNaN(parseFloat(r[k]))));
        const textKeys = keys.filter((k) => !numericKeys.includes(k));
        if (numericKeys.length < 2) { setError("CSV must have at least two numeric columns."); return; }
        const [xKey, yKey] = numericKeys;
        setXLabel(xKey);
        setYLabel(yKey);
        const nameKey = textKeys[0];
        const outlierKey = keys.find((k) =>
          rows.some((r) => r[k]?.toLowerCase() === "true")
        );
        const points: DataPoint[] = [];
        for (const row of rows) {
          const x = parseFloat(row[xKey]);
          const y = parseFloat(row[yKey]);
          if (!isNaN(x) && !isNaN(y))
            points.push({
              x, y,
              name: nameKey ? row[nameKey] : undefined,
              outlier: outlierKey ? row[outlierKey]?.toLowerCase() === "true" : false,
            });
        }
        if (!points.length) { setError("No valid numeric rows found."); return; }
        setDataPoints(points);
        setFileName(sourceName);
        setShowLine(false);
        setPredAge("");
        setZoomLevel(1);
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
    const res = await fetch("/examples/supervised-learning.csv");
    if (!res.ok) { setError("Could not load example file."); return; }
    parseCSV(await res.text(), "supervised-learning.csv");
  };
  const onFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (file) handleFile(file);
  };
  const onDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0]; if (file) handleFile(file);
  };

  const { xMin, xMax, yMin, yMax } = axisBounds();

  // Label for the model dataset in the legend
  const modelLabel =
    eqType === "cubic"
      ? `y = ${p.toFixed(3)}x³ + ${a.toFixed(2)}x² + ${m.toFixed(2)}x + ${c.toFixed(2)}`
      : eqType === "quadratic"
      ? `y = ${a.toFixed(2)}x² + ${m.toFixed(2)}x + ${c.toFixed(2)}`
      : `y = ${m.toFixed(2)}x + ${c.toFixed(2)}`;

  const normalPoints  = dataPoints.filter((p) => !p.outlier);
  const outlierPoints = dataPoints.filter((p) => p.outlier);

  const chartData = {
    datasets: [
      {
        type: "scatter" as const,
        label: "Data",
        data: normalPoints,
        backgroundColor: "rgba(255, 222, 89, 0.8)",
        pointRadius: 5,
        pointHoverRadius: 7,
        borderColor: "#e6c73a",
        borderWidth: 1,
      },
      ...(outlierPoints.length > 0 ? [{
        type: "scatter" as const,
        label: "Outliers",
        data: outlierPoints,
        backgroundColor: "transparent",
        pointRadius: 7,
        pointHoverRadius: 9,
        borderColor: "#ef4444",
        borderWidth: 2,
      }] : []),
      ...(showLine
        ? [{
            type: "line" as const,
            label: modelLabel,
            data: modelPoints(),
            borderColor: "#ffde59",
            borderWidth: 2.5,
            pointRadius: 0,
            tension: 0,
            backgroundColor: "transparent",
          }]
        : []),
      ...(predHeight !== null && predAgeNum !== null
        ? [
            {
              type: "scatter" as const,
              label: `Prediction (age ${predAgeNum})`,
              data: [{ x: predAgeNum, y: predHeight }],
              backgroundColor: "rgba(34, 197, 94, 0.9)",
              pointRadius: 8,
              pointHoverRadius: 10,
              borderColor: "#22c55e",
              borderWidth: 2,
            },
            {
              type: "line" as const,
              label: "_vline",
              data: [{ x: predAgeNum, y: yMin }, { x: predAgeNum, y: predHeight }],
              borderColor: "rgba(34, 197, 94, 0.55)",
              borderWidth: 1.5,
              borderDash: [5, 4],
              pointRadius: 0,
              tension: 0,
              backgroundColor: "transparent",
            },
            {
              type: "line" as const,
              label: "_hline",
              data: [{ x: xMin, y: predHeight }, { x: predAgeNum, y: predHeight }],
              borderColor: "rgba(34, 197, 94, 0.55)",
              borderWidth: 1.5,
              borderDash: [5, 4],
              pointRadius: 0,
              tension: 0,
              backgroundColor: "transparent",
            },
          ]
        : []),
    ],
  };

  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    animation: { duration: 0 },
    scales: {
      x: {
        type: "linear" as const,
        min: xMin, max: xMax,
        title: { display: true, text: xLabel, color: "#ffde59", font: { size: 13 } },
        ticks: { color: "#d4d4d4" },
        grid: { color: "rgba(255,255,255,0.07)" },
      },
      y: {
        type: "linear" as const,
        min: yMin, max: yMax,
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
            const pt = ctx.raw as DataPoint;
            if (ctx.dataset.label === "Data" && pt.name) {
              return `${pt.name}  (${pt.x}, ${pt.y.toFixed(1)} cm)`;
            }
            if (typeof pt.x === "number" && typeof pt.y === "number") {
              return `(${pt.x}, ${pt.y.toFixed(1)})`;
            }
            return "";
          },
        },
      },
    },
  };

  const zoomIn    = () => setZoomLevel((z) => Math.min(z * 1.4, 8));
  const zoomOut   = () => setZoomLevel((z) => Math.max(z / 1.4, 0.15));
  const zoomReset = () => setZoomLevel(1);

  const ZoomBtn = ({ onClick, disabled, children }: {
    onClick: () => void; disabled: boolean; children: React.ReactNode;
  }) => (
    <button
      onClick={onClick}
      disabled={disabled}
      className="flex items-center justify-center rounded-lg text-sm font-semibold transition-all"
      style={{
        background: "#525252",
        color: disabled ? "#555" : "#f5f5f5",
        border: "1px solid #666",
        width: 32, height: 32,
        cursor: disabled ? "not-allowed" : "pointer",
      }}
      onMouseEnter={(e) => { if (!disabled) e.currentTarget.style.background = "#626262"; }}
      onMouseLeave={(e) => { e.currentTarget.style.background = "#525252"; }}
    >
      {children}
    </button>
  );

  // Formula display
  const val = (n: number, digits = 2) => (
    <span style={{ color: "#ffde59", fontStyle: "normal", fontFamily: "var(--font-lexend), sans-serif" }}>
      {Math.abs(n).toFixed(digits)}
    </span>
  );
  const sign = (n: number) => (n >= 0 ? "+" : "−");

  const formulaNode = showLine ? (
    <span style={{ color: "#f5f5f5", fontStyle: "italic", fontFamily: "Georgia, serif", fontWeight: 400 }}>
      {eqType === "cubic" && <>y = {val(p, 3)}x³ {sign(a)} {val(a)}x² {sign(m)} {val(m)}x {sign(c)} {val(c)}</>}
      {eqType === "quadratic" && <>y = {val(a)}x² {sign(m)} {val(m)}x {sign(c)} {val(c)}</>}
      {eqType === "linear" && <>y = {val(m)}x {sign(c)} {val(c)}</>}
    </span>
  ) : (
    <span style={{ color: "#555", fontStyle: "italic", fontFamily: "Georgia, serif", fontWeight: 400 }}>
      {eqType === "cubic" ? "y = px³ + ax² + bx + c" : eqType === "quadratic" ? "y = ax² + bx + c" : "y = mx + c"}
    </span>
  );

  const sliderColor = (active: boolean) => ({
    color: active ? "#ffde59" : "#555",
    transition: "color 0.2s",
  });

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
            <h1 className="text-2xl font-bold" style={{ color: "#ffde59" }}>Supervised Learning</h1>
            <p className="text-sm font-light" style={{ color: "#999" }}>
              {dataPoints.length > 0
                ? <><span style={{ color: "#ffde59" }}>{xLabel}</span> vs <span style={{ color: "#ffde59" }}>{yLabel}</span> · visualise · fit a model</>
                : "Upload a CSV · visualise · fit a model"}
            </p>
          </div>
          <div className="text-xs px-3 py-1 rounded-full font-medium" style={{ background: "#525252", color: "#ffde59", border: "1px solid #e6c73a" }}>
            Regression Demo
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
            <span className="text-xs mt-1 font-light" style={{ color: "#777" }}>Columns: Age, Height (+ optional Name)</span>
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
              <span style={{ color: "#ffde59", fontWeight: 600 }}>{dataPoints.length} points loaded</span>
              <span className="font-light" style={{ color: "#aaa" }}>{xLabel}: {Math.min(...dataPoints.map(d => d.x)).toFixed(1)} – {Math.max(...dataPoints.map(d => d.x)).toFixed(1)}</span>
              <span className="font-light" style={{ color: "#aaa" }}>{yLabel}: {Math.min(...dataPoints.map(d => d.y)).toFixed(1)} – {Math.max(...dataPoints.map(d => d.y)).toFixed(1)}</span>
            </div>
          )}
        </div>

        {error && (
          <div className="rounded-lg px-4 py-3 text-sm font-light" style={{ background: "#5c2020", border: "1px solid #a83232", color: "#f5c5c5" }}>{error}</div>
        )}

        {/* Chart + Controls */}
        <div className="flex flex-col lg:flex-row gap-6" style={{ minHeight: 400 }}>
          {/* Chart */}
          <div className="flex-1 rounded-xl p-4 relative" style={{ background: "#4a4a4a", border: "1px solid #5a5a5a", minHeight: 380 }}>
            {dataPoints.length > 0 ? (
              <>
                <div className="absolute top-4 right-4 flex items-center gap-1.5 z-10">
                  <ZoomBtn onClick={zoomIn} disabled={zoomLevel >= 8}>
                    <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                    </svg>
                  </ZoomBtn>
                  <ZoomBtn onClick={zoomOut} disabled={zoomLevel <= 0.15}>
                    <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 12h-15" />
                    </svg>
                  </ZoomBtn>
                  <ZoomBtn onClick={zoomReset} disabled={zoomLevel === 1}>
                    <svg width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 15 3 9m0 0 6-6M3 9h12a6 6 0 0 1 0 12h-3" />
                    </svg>
                  </ZoomBtn>
                </div>
                <Chart type="scatter" data={chartData} options={chartOptions} />
              </>
            ) : (
              <div className="h-full flex flex-col items-center justify-center gap-3 opacity-30" style={{ minHeight: 360 }}>
                <svg width="52" height="52" fill="none" stroke="#ffde59" strokeWidth="1.2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 3v18h18M7 16l4-5 4 3 4-6" />
                </svg>
                <span className="text-sm font-light">Upload a CSV to see the plot</span>
              </div>
            )}
          </div>

          {/* Controls panel */}
          <div className="rounded-xl flex flex-col overflow-hidden" style={{ background: "#383838", border: "1px solid #5a5a5a", width: "100%", maxWidth: 320 }}>

            {/* Draw Line + Eq type toggle */}
            <div className="px-5 py-4 flex flex-col gap-3" style={{ borderBottom: "1px solid #4a4a4a" }}>
              <button
                onClick={() => { if (!dataPoints.length) return; setShowLine(v => !v); }}
                disabled={!dataPoints.length}
                className="w-full py-2.5 rounded-lg font-semibold text-sm transition-all"
                style={{
                  background: showLine ? "#e6c73a" : "#ffde59",
                  color: "#1a1a1a",
                  opacity: !dataPoints.length ? 0.4 : 1,
                  cursor: !dataPoints.length ? "not-allowed" : "pointer",
                }}
              >
                {showLine ? "Hide Model" : "Draw Model"}
              </button>

              {/* Equation type toggle */}
              <div className="flex rounded-lg overflow-hidden" style={{ border: "1px solid #555" }}>
                {(["linear", "quadratic", "cubic"] as EqType[]).map((type) => (
                  <button
                    key={type}
                    onClick={() => setEqType(type)}
                    className="flex-1 py-1.5 text-xs font-medium capitalize transition-all"
                    style={{
                      background: eqType === type ? "#525252" : "transparent",
                      color: eqType === type ? "#ffde59" : "#666",
                      cursor: "pointer",
                    }}
                  >
                    {type}
                  </button>
                ))}
              </div>

              {!dataPoints.length && (
                <p className="text-xs text-center font-light" style={{ color: "#666" }}>Upload data first</p>
              )}
            </div>

            {/* Formula + Sliders */}
            <div className="flex flex-col px-6 py-5 gap-6" style={{ borderBottom: "1px solid #4a4a4a" }}>
              {/* Formula */}
              <div className="flex items-center justify-center py-1" style={{ fontSize: 22 }}>
                {formulaNode}
              </div>

              {/* p slider — cubic only */}
              {eqType === "cubic" && (
                <div className="flex items-center gap-4">
                  <span style={{ fontSize: 15, fontStyle: "italic", fontFamily: "Georgia, serif", fontWeight: 400, minWidth: 16, ...sliderColor(showLine) }}>p</span>
                  <span className="text-sm font-medium tabular-nums" style={{ minWidth: 42, ...sliderColor(showLine) }}>{p.toFixed(3)}</span>
                  <input
                    type="range" min={-0.5} max={0.5} step={0.001} value={p}
                    disabled={!showLine}
                    onChange={(e) => setP(parseFloat(e.target.value))}
                    className="flex-1"
                    style={{ accentColor: "#ffde59", cursor: showLine ? "pointer" : "not-allowed", opacity: showLine ? 1 : 0.3 }}
                  />
                </div>
              )}

              {/* a slider — quadratic and cubic */}
              {(eqType === "quadratic" || eqType === "cubic") && (
                <div className="flex items-center gap-4">
                  <span style={{ fontSize: 15, fontStyle: "italic", fontFamily: "Georgia, serif", fontWeight: 400, minWidth: 16, ...sliderColor(showLine) }}>a</span>
                  <span className="text-sm font-medium tabular-nums" style={{ minWidth: 42, ...sliderColor(showLine) }}>{a.toFixed(2)}</span>
                  <input
                    type="range" min={-2} max={2} step={0.01} value={a}
                    disabled={!showLine}
                    onChange={(e) => setA(parseFloat(e.target.value))}
                    className="flex-1"
                    style={{ accentColor: "#ffde59", cursor: showLine ? "pointer" : "not-allowed", opacity: showLine ? 1 : 0.3 }}
                  />
                </div>
              )}

              {/* m / b slider */}
              <div className="flex items-center gap-4">
                <span style={{ fontSize: 15, fontStyle: "italic", fontFamily: "Georgia, serif", fontWeight: 400, minWidth: 16, ...sliderColor(showLine) }}>
                  {eqType === "linear" ? "m" : "b"}
                </span>
                <span className="text-sm font-medium tabular-nums" style={{ minWidth: 42, ...sliderColor(showLine) }}>{m.toFixed(1)}</span>
                <input
                  type="range" min={-30} max={30} step={0.005} value={m}
                  disabled={!showLine}
                  onChange={(e) => setM(parseFloat(e.target.value))}
                  className="flex-1"
                  style={{ accentColor: "#ffde59", cursor: showLine ? "pointer" : "not-allowed", opacity: showLine ? 1 : 0.3 }}
                />
              </div>

              {/* c slider */}
              <div className="flex items-center gap-4">
                <span style={{ fontSize: 15, fontStyle: "italic", fontFamily: "Georgia, serif", fontWeight: 400, minWidth: 16, ...sliderColor(showLine) }}>c</span>
                <span className="text-sm font-medium tabular-nums" style={{ minWidth: 42, ...sliderColor(showLine) }}>{c.toFixed(1)}</span>
                <input
                  type="range" min={-500} max={500} step={0.005} value={c}
                  disabled={!showLine}
                  onChange={(e) => setC(parseFloat(e.target.value))}
                  className="flex-1"
                  style={{ accentColor: "#ffde59", cursor: showLine ? "pointer" : "not-allowed", opacity: showLine ? 1 : 0.3 }}
                />
              </div>

              {!showLine && dataPoints.length > 0 && (
                <p className="text-xs text-center font-light" style={{ color: "#555" }}>Click &quot;Draw Model&quot; to enable sliders</p>
              )}
            </div>

            {/* Prediction block */}
            <div className="px-6 py-5 flex flex-col gap-4">
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full" style={{ background: "#22c55e" }} />
                <span className="text-sm font-semibold" style={{ color: "#f5f5f5" }}>Predict {yLabel}</span>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-sm font-light" style={{ color: "#aaa", whiteSpace: "nowrap" }}>{xLabel}</span>
                <input
                  type="number" placeholder="e.g. 12" value={predAge}
                  disabled={!showLine}
                  onChange={(e) => setPredAge(e.target.value)}
                  className="flex-1 rounded-lg px-3 py-2 text-sm outline-none"
                  style={{ background: "#2e2e2e", color: "#f5f5f5", border: "1px solid #555", opacity: showLine ? 1 : 0.4 }}
                />
              </div>
              {predHeight !== null ? (
                <div
                  className="rounded-lg px-4 py-3 flex items-center justify-between"
                  style={{ background: "rgba(34,197,94,0.1)", border: "1px solid rgba(34,197,94,0.35)" }}
                >
                  <span className="text-sm font-light" style={{ color: "#86efac" }}>Predicted {yLabel}</span>
                  <span className="text-base font-semibold tabular-nums" style={{ color: "#22c55e" }}>{predHeight.toFixed(1)}</span>
                </div>
              ) : (
                <p className="text-xs font-light" style={{ color: "#555" }}>
                  {showLine ? "Enter an age to predict height" : "Draw a model first to enable prediction"}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
