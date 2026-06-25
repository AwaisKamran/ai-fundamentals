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
  type Plugin,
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

interface Sample {
  x: number;
  y: number;
  name?: string;
  label: string;
}

interface BBox {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

interface BaseNode {
  id: number;
  depth: number;
  n: number;
  counts: Record<string, number>;
  prediction: string;
  bbox: BBox;
}
interface LeafNode extends BaseNode {
  type: "leaf";
}
interface SplitNode extends BaseNode {
  type: "split";
  feature: "x" | "y";
  threshold: number;
  left: TreeNode;
  right: TreeNode;
}
type TreeNode = LeafNode | SplitNode;

const CLASS_COLORS = ["#ff6b6b", "#5b9cff", "#34d399", "#fbbf24"];

const countBy = (samples: Sample[]) => {
  const counts: Record<string, number> = {};
  for (const s of samples) counts[s.label] = (counts[s.label] ?? 0) + 1;
  return counts;
};

// Gini impurity: 0 = perfectly pure (one class), higher = more mixed.
const gini = (counts: Record<string, number>, n: number) => {
  if (n === 0) return 0;
  let sum = 0;
  for (const c of Object.values(counts)) sum += (c / n) * (c / n);
  return 1 - sum;
};

const majority = (counts: Record<string, number>) =>
  Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];

// Custom plugin: shade each leaf's rectangle with its predicted-class colour.
// This is the tree's decision boundary — the boxes it carves the world into.
const regionPlugin: Plugin<"scatter"> = {
  id: "regions",
  beforeDatasetsDraw(chart, _args, opts) {
    const leaves = (opts as { leaves?: { bbox: BBox; color: string }[] }).leaves;
    if (!leaves) return;
    const { ctx, chartArea, scales } = chart;
    const sx = scales.x, sy = scales.y;
    ctx.save();
    for (const lf of leaves) {
      const x1 = Math.max(sx.getPixelForValue(lf.bbox.xMin), chartArea.left);
      const x2 = Math.min(sx.getPixelForValue(lf.bbox.xMax), chartArea.right);
      const y1 = Math.max(sy.getPixelForValue(lf.bbox.yMax), chartArea.top);
      const y2 = Math.min(sy.getPixelForValue(lf.bbox.yMin), chartArea.bottom);
      if (x2 <= x1 || y2 <= y1) continue;
      ctx.fillStyle = lf.color + "22";
      ctx.fillRect(x1, y1, x2 - x1, y2 - y1);
    }
    ctx.restore();
  },
};

const fmt = (v: number) => {
  const r = Math.round(v * 10) / 10;
  return Number.isInteger(r) ? `${r}` : r.toFixed(1);
};

export default function DecisionTrees() {
  const [dataPoints, setDataPoints] = useState<Sample[]>([]);
  const [fileName, setFileName] = useState<string | null>(null);
  const [xLabel, setXLabel] = useState("X");
  const [yLabel, setYLabel] = useState("Y");
  const [error, setError] = useState<string | null>(null);
  const [maxDepth, setMaxDepth] = useState(2);
  const [query, setQuery] = useState<{ x: number; y: number } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const classes = useMemo(
    () => [...new Set(dataPoints.map((p) => p.label))],
    [dataPoints]
  );
  const classColor = (label: string) =>
    CLASS_COLORS[classes.indexOf(label) % CLASS_COLORS.length];
  const labelFor = (feature: "x" | "y") => (feature === "x" ? xLabel : yLabel);

  const bounds = useMemo<BBox>(() => {
    if (!dataPoints.length) return { xMin: 0, xMax: 10, yMin: 0, yMax: 10 };
    const xs = dataPoints.map((p) => p.x);
    const ys = dataPoints.map((p) => p.y);
    const padX = (Math.max(...xs) - Math.min(...xs)) * 0.12 || 1;
    const padY = (Math.max(...ys) - Math.min(...ys)) * 0.12 || 1;
    return {
      xMin: Math.min(...xs) - padX,
      xMax: Math.max(...xs) + padX,
      yMin: Math.min(...ys) - padY,
      yMax: Math.max(...ys) + padY,
    };
  }, [dataPoints]);

  // Build the tree with CART: at each node, try every split on every feature
  // and keep the one that most reduces Gini impurity. Recurse until pure,
  // out of useful questions, or we hit the depth limit.
  const tree = useMemo<TreeNode | null>(() => {
    if (!dataPoints.length) return null;
    let nextId = 0;
    const build = (samples: Sample[], depth: number, bbox: BBox): TreeNode => {
      const counts = countBy(samples);
      const prediction = majority(counts);
      const g = gini(counts, samples.length);
      const base: BaseNode = { id: nextId++, depth, n: samples.length, counts, prediction, bbox };

      if (depth >= maxDepth || g === 0 || samples.length < 2) {
        return { ...base, type: "leaf" };
      }

      let best: { feature: "x" | "y"; t: number; wg: number; left: Sample[]; right: Sample[] } | null = null;
      for (const feature of ["x", "y"] as const) {
        const vals = [...new Set(samples.map((s) => s[feature]))].sort((a, b) => a - b);
        for (let i = 0; i < vals.length - 1; i++) {
          const t = (vals[i] + vals[i + 1]) / 2;
          const left = samples.filter((s) => s[feature] <= t);
          const right = samples.filter((s) => s[feature] > t);
          if (!left.length || !right.length) continue;
          const wg =
            (left.length * gini(countBy(left), left.length) +
              right.length * gini(countBy(right), right.length)) /
            samples.length;
          if (!best || wg < best.wg) best = { feature, t, wg, left, right };
        }
      }

      // No split actually helps → make this a leaf.
      if (!best || best.wg >= g - 1e-9) return { ...base, type: "leaf" };

      const lbb = { ...bbox };
      const rbb = { ...bbox };
      if (best.feature === "x") { lbb.xMax = best.t; rbb.xMin = best.t; }
      else { lbb.yMax = best.t; rbb.yMin = best.t; }

      return {
        ...base,
        type: "split",
        feature: best.feature,
        threshold: best.t,
        left: build(best.left, depth + 1, lbb),
        right: build(best.right, depth + 1, rbb),
      };
    };
    return build(dataPoints, 0, { ...bounds });
  }, [dataPoints, maxDepth, bounds]);

  // Walk a point down the tree, recording the questions asked along the way.
  const trace = useMemo(() => {
    if (!tree || !query) return null;
    const steps: { question: string; answer: "Yes" | "No"; value: number }[] = [];
    const pathIds = new Set<number>();
    let node: TreeNode = tree;
    pathIds.add(node.id);
    while (node.type === "split") {
      const value = query[node.feature];
      const yes = value <= node.threshold;
      steps.push({
        question: `${labelFor(node.feature)} ≤ ${fmt(node.threshold)}?`,
        answer: yes ? "Yes" : "No",
        value,
      });
      node = yes ? node.left : node.right;
      pathIds.add(node.id);
    }
    return { steps, pathIds, prediction: node.prediction };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tree, query, xLabel, yLabel]);

  const predict = (n: TreeNode, x: number, y: number): string => {
    let node = n;
    while (node.type === "split") node = (node.feature === "x" ? x : y) <= node.threshold ? node.left : node.right;
    return node.prediction;
  };

  // How many training kids does the current tree get right? Climbs toward 100%
  // as depth grows — the seed of the overfitting conversation.
  const accuracy = useMemo(() => {
    if (!tree || !dataPoints.length) return null;
    const correct = dataPoints.filter((p) => predict(tree, p.x, p.y) === p.label).length;
    return { correct, total: dataPoints.length };
  }, [tree, dataPoints]);

  // Flatten the tree into leaves (for region shading) and splits (for cut lines).
  const { leaves, splits } = useMemo(() => {
    const leaves: { bbox: BBox; color: string }[] = [];
    const splits: SplitNode[] = [];
    const walk = (node: TreeNode | null) => {
      if (!node) return;
      if (node.type === "leaf") leaves.push({ bbox: node.bbox, color: classColor(node.prediction) });
      else { splits.push(node); walk(node.left); walk(node.right); }
    };
    walk(tree);
    return { leaves, splits };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tree, classes]);

  // Lay the tree out: leaves get evenly spaced columns, parents centre over
  // their children. Produces pixel positions for node cards + connector lines.
  const layout = useMemo(() => {
    if (!tree) return null;
    const NODE_W = 158, NODE_H = 80, GAP_X = 22, GAP_Y = 56;
    const unitX = NODE_W + GAP_X;
    const ux = new Map<number, number>();
    let leafIdx = 0;
    const assign = (n: TreeNode): number => {
      if (n.type === "leaf") { const v = leafIdx++; ux.set(n.id, v); return v; }
      const m = (assign(n.left) + assign(n.right)) / 2;
      ux.set(n.id, m);
      return m;
    };
    assign(tree);

    const px = (n: TreeNode) => ux.get(n.id)! * unitX;
    const py = (n: TreeNode) => n.depth * (NODE_H + GAP_Y);

    const nodes: { node: TreeNode; x: number; y: number }[] = [];
    const links: { x1: number; y1: number; x2: number; y2: number; label: string; on: boolean; from: number; to: number }[] = [];
    const path = trace?.pathIds ?? new Set<number>();
    const walk = (n: TreeNode) => {
      nodes.push({ node: n, x: px(n), y: py(n) });
      if (n.type === "split") {
        for (const [child, label] of [[n.left, "Yes"], [n.right, "No"]] as const) {
          links.push({
            x1: px(n) + NODE_W / 2, y1: py(n) + NODE_H,
            x2: px(child) + NODE_W / 2, y2: py(child),
            label, from: n.id, to: child.id,
            on: path.has(n.id) && path.has(child.id),
          });
        }
        walk(n.left);
        walk(n.right);
      }
    };
    walk(tree);

    const width = Math.max(leafIdx, 1) * unitX;
    const height = Math.max(...nodes.map((d) => d.y)) + NODE_H;
    return { nodes, links, width, height, NODE_W, NODE_H };
  }, [tree, trace]);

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
        const points: Sample[] = [];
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
    const res = await fetch("/examples/playground-sports.csv");
    if (!res.ok) { setError("Could not load example file."); return; }
    parseCSV(await res.text(), "playground-sports.csv");
  };
  const onFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (file) handleFile(file);
  };
  const onDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0]; if (file) handleFile(file);
  };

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
      ...splits.map((s, i) => ({
        type: "line" as const,
        label: `_cut${i}`,
        data:
          s.feature === "x"
            ? [{ x: s.threshold, y: s.bbox.yMin }, { x: s.threshold, y: s.bbox.yMax }]
            : [{ x: s.bbox.xMin, y: s.threshold }, { x: s.bbox.xMax, y: s.threshold }],
        borderColor: "rgba(255, 222, 89, 0.55)",
        borderWidth: Math.max(2.6 - s.depth * 0.5, 1),
        pointRadius: 0,
        tension: 0,
        backgroundColor: "transparent",
      })),
      ...(query
        ? [{
            type: "scatter" as const,
            label: "New kid",
            data: [query],
            backgroundColor: trace ? classColor(trace.prediction) : "#22c55e",
            pointRadius: 11,
            pointHoverRadius: 13,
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
      regions: { leaves },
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
        callbacks: {
          label: (ctx: { raw: unknown; dataset: { label?: string } }) => {
            const pt = ctx.raw as Sample;
            if (pt.name) return `${pt.name} — ${pt.label} (${fmt(pt.x)}, ${fmt(pt.y)})`;
            if (typeof pt.x === "number" && typeof pt.y === "number")
              return `(${fmt(pt.x)}, ${fmt(pt.y)})`;
            return "";
          },
        },
      },
    },
  };

  // Tiny stacked bar showing the class mix inside a node.
  const CountBar = ({ counts, n }: { counts: Record<string, number>; n: number }) => (
    <div className="flex w-full h-1.5 rounded-full overflow-hidden" style={{ background: "#2f2f2f" }}>
      {Object.entries(counts)
        .sort((a, b) => b[1] - a[1])
        .map(([label, c]) => (
          <div key={label} style={{ width: `${(c / n) * 100}%`, background: classColor(label) }} />
        ))}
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
            <h1 className="text-2xl font-bold" style={{ color: "#ffde59" }}>Decision Trees</h1>
            <p className="text-sm font-light" style={{ color: "#999" }}>
              {dataPoints.length > 0
                ? <>Slide <span style={{ color: "#ffde59" }}>max questions</span> to grow the tree · click the chart to drop a <span style={{ color: "#ffde59" }}>new kid</span> and trace its path</>
                : "Upload labelled data · let the tree learn yes/no questions that sort it"}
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
            <div className="flex flex-col gap-1 text-sm px-4 py-3 rounded-lg" style={{ background: "#525252", minWidth: 150 }}>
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
          <div className="flex-1 rounded-xl p-4" style={{ background: "#4a4a4a", border: "1px solid #5a5a5a", minHeight: 380, cursor: dataPoints.length ? "crosshair" : "default" }}>
            {dataPoints.length > 0 ? (
              <Chart type="scatter" data={chartData} options={chartOptions} plugins={[regionPlugin]} />
            ) : (
              <div className="h-full flex flex-col items-center justify-center gap-3 opacity-30" style={{ minHeight: 360 }}>
                <svg width="52" height="52" fill="none" stroke="#ffde59" strokeWidth="1.2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 3v6m0 0-4 4m4-4 4 4M8 13v2a2 2 0 0 0 2 2h0M16 13v2a2 2 0 0 1-2 2h0" />
                  <circle cx="12" cy="3" r="1.4" /><circle cx="8" cy="20" r="1.4" /><circle cx="16" cy="20" r="1.4" />
                </svg>
                <span className="text-sm font-light">Upload a CSV to see the plot</span>
              </div>
            )}
          </div>

          {/* Controls panel */}
          <div className="rounded-xl flex flex-col overflow-hidden" style={{ background: "#383838", border: "1px solid #5a5a5a", width: "100%", maxWidth: 320 }}>
            {/* depth slider */}
            <div className="px-6 py-5 flex flex-col gap-4" style={{ borderBottom: "1px solid #4a4a4a" }}>
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">Max questions</span>
                <span className="text-lg font-bold tabular-nums px-2.5 py-0.5 rounded-lg" style={{ background: "#525252", color: "#ffde59" }}>
                  {maxDepth}
                </span>
              </div>
              <input
                type="range" min={1} max={4} step={1} value={maxDepth}
                disabled={!dataPoints.length}
                onChange={(e) => setMaxDepth(parseInt(e.target.value))}
                style={{ accentColor: "#ffde59", cursor: dataPoints.length ? "pointer" : "not-allowed", opacity: dataPoints.length ? 1 : 0.3 }}
              />
              {accuracy && (
                <div className="flex items-center justify-between text-xs">
                  <span className="font-light" style={{ color: "#999" }}>Gets right on training data</span>
                  <span className="font-semibold tabular-nums" style={{ color: "#ffde59" }}>
                    {accuracy.correct}/{accuracy.total}
                  </span>
                </div>
              )}
              <p className="text-xs font-light" style={{ color: "#777" }}>
                More questions fit the data better — until the tree starts memorising quirks instead of learning the pattern.
              </p>
            </div>

            {/* Verdict / path */}
            <div className="px-6 py-5 flex flex-col gap-4">
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full" style={{ background: "#22c55e" }} />
                <span className="text-sm font-semibold">The questions asked</span>
              </div>
              {trace ? (
                <>
                  <div className="flex flex-col gap-2">
                    {trace.steps.map((step, i) => (
                      <div key={i} className="flex flex-col gap-0.5 rounded-lg px-3 py-2" style={{ background: "#454545" }}>
                        <span className="text-xs font-light" style={{ color: "#ccc" }}>{step.question}</span>
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-light" style={{ color: "#888" }}>value = {fmt(step.value)}</span>
                          <span
                            className="text-xs font-semibold px-2 py-0.5 rounded-full"
                            style={{
                              background: step.answer === "Yes" ? "#1f3d2b" : "#3d2020",
                              color: step.answer === "Yes" ? "#5fdc8b" : "#f5a3a3",
                            }}
                          >
                            {step.answer}
                          </span>
                        </div>
                      </div>
                    ))}
                    {!trace.steps.length && (
                      <p className="text-xs font-light" style={{ color: "#888" }}>
                        With 0 questions the tree just guesses the most common class.
                      </p>
                    )}
                  </div>
                  <div
                    className="rounded-lg px-4 py-3 flex items-center justify-between"
                    style={{ background: `${classColor(trace.prediction)}1a`, border: `1px solid ${classColor(trace.prediction)}59` }}
                  >
                    <span className="text-sm font-light" style={{ color: "#ccc" }}>Verdict</span>
                    <span className="text-base font-semibold" style={{ color: classColor(trace.prediction) }}>{trace.prediction}</span>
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
                  {dataPoints.length ? "Click anywhere on the chart to drop a new kid and watch it fall through the questions." : "Upload data first."}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* The tree itself */}
        {layout && (
          <div className="rounded-xl p-4" style={{ background: "#383838", border: "1px solid #5a5a5a" }}>
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm font-semibold" style={{ color: "#ffde59" }}>The decision tree</span>
              <span className="text-xs font-light" style={{ color: "#888" }}>
                each box asks one yes/no question · follow <span style={{ color: "#5fdc8b" }}>Yes</span> left, <span style={{ color: "#f5a3a3" }}>No</span> right
              </span>
            </div>
            <div className="overflow-x-auto pb-2">
              <div className="relative mx-auto" style={{ width: layout.width, height: layout.height, minWidth: "100%" }}>
                <svg className="absolute inset-0 pointer-events-none" width={layout.width} height={layout.height}>
                  {layout.links.map((l, i) => (
                    <g key={i}>
                      <line
                        x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2}
                        stroke={l.on ? "#ffde59" : "#5a5a5a"}
                        strokeWidth={l.on ? 2.5 : 1.5}
                      />
                      <text
                        x={(l.x1 + l.x2) / 2 + (l.label === "Yes" ? -10 : 10)}
                        y={(l.y1 + l.y2) / 2}
                        fill={l.on ? "#ffde59" : "#888"}
                        fontSize={11}
                        fontWeight={600}
                        textAnchor="middle"
                      >
                        {l.label}
                      </text>
                    </g>
                  ))}
                </svg>
                {layout.nodes.map(({ node, x, y }) => {
                  const on = trace?.pathIds.has(node.id) ?? false;
                  return (
                    <div
                      key={node.id}
                      className="absolute rounded-lg px-3 py-2 flex flex-col gap-1.5"
                      style={{
                        left: x, top: y, width: layout.NODE_W, height: layout.NODE_H,
                        background: node.type === "leaf" ? `${classColor(node.prediction)}1f` : "#4a4a4a",
                        border: on
                          ? "1.5px solid #ffde59"
                          : node.type === "leaf"
                          ? `1px solid ${classColor(node.prediction)}66`
                          : "1px solid #5a5a5a",
                        boxShadow: on ? "0 0 0 3px rgba(255,222,89,0.18)" : "none",
                      }}
                    >
                      {node.type === "split" ? (
                        <span className="text-xs font-medium leading-tight" style={{ color: "#f5f5f5" }}>
                          {labelFor(node.feature)} ≤ {fmt(node.threshold)}?
                        </span>
                      ) : (
                        <span className="text-xs font-semibold flex items-center gap-1.5" style={{ color: classColor(node.prediction) }}>
                          <span className="w-2 h-2 rounded-full" style={{ background: classColor(node.prediction) }} />
                          {node.prediction}
                        </span>
                      )}
                      <CountBar counts={node.counts} n={node.n} />
                      <span className="text-[10px] font-light mt-auto" style={{ color: "#888" }}>
                        {node.n} kids{node.type === "leaf" ? "" : ` · mix ${(gini(node.counts, node.n) * 100).toFixed(0)}%`}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
