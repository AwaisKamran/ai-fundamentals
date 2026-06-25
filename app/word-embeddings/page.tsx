"use client";

import { useMemo, useRef, useState } from "react";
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
  type ChartData,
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

// ---------------------------------------------------------------------------
// The "embedding space". Real word2vec vectors have hundreds of dimensions;
// here they're hand-placed in 2D so the famous relationships line up exactly:
//   - male → female is a constant vector  (man→woman, king→queen, …)
//   - capital → country is a constant vector  (paris→france, …)
//   - young → adult is a constant vector  (puppy→dog, kitten→cat, …)
// That's the whole idea: meaning becomes direction, similarity becomes distance.
// ---------------------------------------------------------------------------
interface WordVec {
  word: string;
  cat: "people" | "places" | "animals";
  x: number;
  y: number;
}

const WORDS: WordVec[] = [
  // People & royalty — gender shifts the point by +3 in y
  { word: "man", cat: "people", x: 3, y: 3 },
  { word: "woman", cat: "people", x: 3, y: 6 },
  { word: "king", cat: "people", x: 6, y: 3 },
  { word: "queen", cat: "people", x: 6, y: 6 },
  { word: "prince", cat: "people", x: 9, y: 3 },
  { word: "princess", cat: "people", x: 9, y: 6 },
  { word: "uncle", cat: "people", x: 3, y: 9 },
  { word: "aunt", cat: "people", x: 3, y: 12 },
  { word: "actor", cat: "people", x: 6, y: 9 },
  { word: "actress", cat: "people", x: 6, y: 12 },
  { word: "boy", cat: "people", x: 9, y: 9 },
  { word: "girl", cat: "people", x: 9, y: 12 },
  // Countries & capitals — "is the country of" shifts the point by +3 in x
  { word: "paris", cat: "places", x: 14, y: 15 },
  { word: "france", cat: "places", x: 17, y: 15 },
  { word: "rome", cat: "places", x: 14, y: 18 },
  { word: "italy", cat: "places", x: 17, y: 18 },
  { word: "berlin", cat: "places", x: 14, y: 21 },
  { word: "germany", cat: "places", x: 17, y: 21 },
  { word: "tokyo", cat: "places", x: 20, y: 15 },
  { word: "japan", cat: "places", x: 23, y: 15 },
  { word: "madrid", cat: "places", x: 20, y: 18 },
  { word: "spain", cat: "places", x: 23, y: 18 },
  // Animals — "young → adult" shifts the point by -2 in y
  { word: "dog", cat: "animals", x: 15, y: 4 },
  { word: "puppy", cat: "animals", x: 15, y: 6 },
  { word: "cat", cat: "animals", x: 18, y: 4 },
  { word: "kitten", cat: "animals", x: 18, y: 6 },
  { word: "horse", cat: "animals", x: 21, y: 4 },
  { word: "foal", cat: "animals", x: 21, y: 6 },
];

const CATS = [
  { key: "people", label: "People & royalty", color: "#ff6b6b" },
  { key: "places", label: "Countries & capitals", color: "#5b9cff" },
  { key: "animals", label: "Animals", color: "#34d399" },
] as const;

// Curated analogies that resolve cleanly (a − b + c = ?)
const PRESETS = [
  { a: "king", b: "man", c: "woman" },
  { a: "paris", b: "france", c: "italy" },
  { a: "puppy", b: "dog", c: "cat" },
];

const catColor = (cat: string) => CATS.find((c) => c.key === cat)?.color ?? "#aaa";
const vec = (w: string) => WORDS.find((d) => d.word === w)!;

// Chart bounds, padded — WORDS is static so compute once
const BOUNDS = (() => {
  const xs = WORDS.map((w) => w.x);
  const ys = WORDS.map((w) => w.y);
  const padX = (Math.max(...xs) - Math.min(...xs)) * 0.14;
  const padY = (Math.max(...ys) - Math.min(...ys)) * 0.12;
  return {
    xMin: Math.min(...xs) - padX,
    xMax: Math.max(...xs) + padX,
    yMin: Math.min(...ys) - padY,
    yMax: Math.max(...ys) + padY,
  };
})();

// --- Dimension explorer geometry (real, rotatable 3D — orthographic projection) ---
const DIM_RANGE = 6;                 // slider range 0..6
const DIM_HALF = DIM_RANGE / 2;      // we orbit around the cube's centre
const DIM_SCALE = 24;                // pixels per unit
const DIM_MIDX = 200, DIM_MIDY = 170;
// 4th coordinate has no axis left to draw — we render it as a hue (blue → red)
const wColour = (w: number) => `hsl(${210 - (w / DIM_RANGE) * 210}, 65%, 60%)`;
// the 8 corners and 12 edges of the bounding cube, drawn faintly as depth cues
const CUBE_CORNERS: [number, number, number][] = [];
for (let i = 0; i < 8; i++) CUBE_CORNERS.push([i & 1 ? DIM_RANGE : 0, i & 2 ? DIM_RANGE : 0, i & 4 ? DIM_RANGE : 0]);
const CUBE_EDGES: [number, number][] = [];
for (let i = 0; i < 8; i++) for (const bit of [1, 2, 4]) { const j = i | bit; if (j !== i) CUBE_EDGES.push([i, j]); }

// A point as it lives inside a Chart.js dataset, carrying its own label + state
interface WordPoint {
  x: number;
  y: number;
  word?: string;
  cat?: string;
  active?: boolean;
  dim?: boolean;
}

// Draw a filled arrowhead at (x2,y2) pointing away from (x1,y1)
function drawArrow(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string
) {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const head = 9;
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - head * Math.cos(angle - Math.PI / 6), y2 - head * Math.sin(angle - Math.PI / 6));
  ctx.lineTo(x2 - head * Math.cos(angle + Math.PI / 6), y2 - head * Math.sin(angle + Math.PI / 6));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// Plugin: render each word's text beside its dot, and arrowheads on "_arrow*" lines
const wordPlugin: Plugin<"scatter"> = {
  id: "wordEmbeddings",
  afterDatasetsDraw(chart) {
    const ctx = chart.ctx;
    chart.data.datasets.forEach((dataset, di) => {
      const ds = dataset as { type?: string; label?: string; borderColor?: string; data: unknown[] };
      const meta = chart.getDatasetMeta(di);
      const label = ds.label ?? "";

      if (ds.type === "line" && label.startsWith("_arrow") && meta.data.length >= 2) {
        const from = meta.data[meta.data.length - 2] as unknown as { x: number; y: number };
        const to = meta.data[meta.data.length - 1] as unknown as { x: number; y: number };
        drawArrow(ctx, from.x, from.y, to.x, to.y, ds.borderColor ?? "#fff");
      }

      if (ds.type === "scatter") {
        meta.data.forEach((el, i) => {
          const pt = ds.data[i] as unknown as WordPoint;
          if (!pt?.word) return;
          const px = (el as unknown as { x: number; y: number }).x;
          const py = (el as unknown as { x: number; y: number }).y;
          ctx.save();
          ctx.font = `${pt.active ? 700 : 600} ${pt.active ? 13 : 12}px var(--font-lexend), system-ui, sans-serif`;
          ctx.fillStyle = pt.dim ? "#6f6f6f" : pt.active ? "#ffde59" : "#e6e6e6";
          ctx.textAlign = "left";
          ctx.textBaseline = "middle";
          ctx.fillText(pt.word, px + 9, py);
          ctx.restore();
        });
      }
    });
  },
};

type Mode = "neighbours" | "analogy";

export default function WordEmbeddings() {
  const [mode, setMode] = useState<Mode>("neighbours");

  // Neighbours mode
  const [selected, setSelected] = useState<string | null>("king");
  const [k, setK] = useState(3);

  // Analogy mode  (a − b + c = ?)
  const [a, setA] = useState("king");
  const [b, setB] = useState("man");
  const [c, setC] = useState("woman");

  // Dimension explorer  ([1,2] → [1,2,3] → [1,2,3,4])
  const [dims, setDims] = useState(2);
  const [coords, setCoords] = useState({ x: 1, y: 2, z: 3, w: 4 });
  const [yaw, setYaw] = useState(0.7);
  const [pitch, setPitch] = useState(-0.5);
  const dragRef = useRef<{ x: number; y: number } | null>(null);
  const onDragStart = (e: React.PointerEvent) => { if (dims < 3) return; dragRef.current = { x: e.clientX, y: e.clientY }; };
  const onDragMove = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.x;
    const dy = e.clientY - dragRef.current.y;
    dragRef.current = { x: e.clientX, y: e.clientY };
    setYaw((v) => v + dx * 0.01);
    setPitch((v) => Math.max(-0.9, Math.min(0.9, v + dy * 0.01)));
  };
  const onDragEnd = () => { dragRef.current = null; };

  const neighbours = useMemo(() => {
    if (!selected) return [];
    const s = vec(selected);
    return WORDS.filter((w) => w.word !== selected)
      .map((w) => ({ ...w, dist: Math.hypot(w.x - s.x, w.y - s.y) }))
      .sort((p, q) => p.dist - q.dist)
      .slice(0, k);
  }, [selected, k]);

  const analogy = useMemo(() => {
    const va = vec(a), vb = vec(b), vc = vec(c);
    const target = { x: va.x - vb.x + vc.x, y: va.y - vb.y + vc.y };
    const ranked = WORDS.filter((w) => ![a, b, c].includes(w.word))
      .map((w) => ({ ...w, dist: Math.hypot(w.x - target.x, w.y - target.y) }))
      .sort((p, q) => p.dist - q.dist);
    return { va, vb, vc, target, predicted: ranked[0] };
  }, [a, b, c]);

  // Which words are "in focus" — everything else fades out
  const activeWords = useMemo(() => {
    if (mode === "neighbours")
      return new Set(selected ? [selected, ...neighbours.map((n) => n.word)] : []);
    return new Set([a, b, c, analogy.predicted.word]);
  }, [mode, selected, neighbours, a, b, c, analogy]);

  const dimming = mode === "analogy" || selected !== null;

  // ---- Chart datasets ----
  const baseDatasets = CATS.map((cat) => ({
    type: "scatter" as const,
    label: cat.label,
    data: WORDS.filter((w) => w.cat === cat.key).map(
      (w): WordPoint => ({
        x: w.x,
        y: w.y,
        word: w.word,
        cat: w.cat,
        active: activeWords.has(w.word),
        dim: dimming && !activeWords.has(w.word),
      })
    ),
    backgroundColor: (ctx: { raw?: unknown }) =>
      (ctx.raw as WordPoint)?.dim ? cat.color + "33" : cat.color,
    pointRadius: 6,
    pointHoverRadius: 8,
    borderColor: "rgba(255,255,255,0.55)",
    borderWidth: 1,
  }));

  const overlays: object[] = [];

  if (mode === "neighbours" && selected) {
    const s = vec(selected);
    // dashed link from the selected word to each neighbour
    neighbours.forEach((n, i) => {
      overlays.push({
        type: "line" as const,
        label: `_link${i}`,
        data: [{ x: s.x, y: s.y }, { x: n.x, y: n.y }],
        borderColor: "rgba(255,222,89,0.45)",
        borderWidth: 1.5,
        borderDash: [4, 4],
        pointRadius: 0,
        tension: 0,
      });
    });
    // ring around the neighbours
    overlays.push({
      type: "scatter" as const,
      label: "_nbr",
      data: neighbours.map((n) => ({ x: n.x, y: n.y })),
      backgroundColor: "transparent",
      pointRadius: 11,
      borderColor: "#ffde59",
      borderWidth: 2,
    });
    // selected word marker
    overlays.push({
      type: "scatter" as const,
      label: "_sel",
      data: [{ x: s.x, y: s.y }],
      backgroundColor: "#ffde59",
      pointRadius: 9,
      pointStyle: "rectRot" as const,
      borderColor: "#1a1a1a",
      borderWidth: 1.5,
    });
  }

  if (mode === "analogy") {
    const { va, vb, vc, target, predicted } = analogy;
    // parallelogram sides (faint) — shows a−b and c−target are the same vector
    overlays.push(
      {
        type: "line" as const,
        label: "_sideBC",
        data: [{ x: vb.x, y: vb.y }, { x: vc.x, y: vc.y }],
        borderColor: "rgba(255,255,255,0.18)",
        borderWidth: 1.5,
        borderDash: [5, 5],
        pointRadius: 0,
        tension: 0,
      },
      {
        type: "line" as const,
        label: "_sideAT",
        data: [{ x: va.x, y: va.y }, { x: target.x, y: target.y }],
        borderColor: "rgba(255,255,255,0.18)",
        borderWidth: 1.5,
        borderDash: [5, 5],
        pointRadius: 0,
        tension: 0,
      }
    );
    // the relationship vector (b → a) and the same vector applied (c → target)
    overlays.push(
      {
        type: "line" as const,
        label: "_arrowRel",
        data: [{ x: vb.x, y: vb.y }, { x: va.x, y: va.y }],
        borderColor: "#ffde59",
        borderWidth: 2.5,
        pointRadius: 0,
        tension: 0,
      },
      {
        type: "line" as const,
        label: "_arrowApply",
        data: [{ x: vc.x, y: vc.y }, { x: target.x, y: target.y }],
        borderColor: "#ffde59",
        borderWidth: 2.5,
        pointRadius: 0,
        tension: 0,
      }
    );
    // where the arithmetic lands, and the nearest real word to it
    overlays.push(
      {
        type: "scatter" as const,
        label: "_target",
        data: [{ x: target.x, y: target.y }],
        backgroundColor: "transparent",
        pointRadius: 7,
        pointStyle: "rectRot" as const,
        borderColor: "#ffde59",
        borderWidth: 2,
      },
      {
        type: "scatter" as const,
        label: "_pred",
        data: [{ x: predicted.x, y: predicted.y }],
        backgroundColor: "transparent",
        pointRadius: 12,
        borderColor: "#34d399",
        borderWidth: 2.5,
      }
    );
  }

  const chartData = { datasets: [...baseDatasets, ...overlays] } as unknown as ChartData<"scatter">;

  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    animation: { duration: 0 },
    layout: { padding: { right: 48 } }, // room for labels near the edge
    onClick: (event: ChartEvent, _e: unknown[], chart: ChartJS) => {
      if (mode !== "neighbours" || event.x == null || event.y == null) return;
      const x = chart.scales.x.getValueForPixel(event.x);
      const y = chart.scales.y.getValueForPixel(event.y);
      if (x == null || y == null) return;
      let best: WordVec | null = null;
      let bd = Infinity;
      for (const w of WORDS) {
        const d = Math.hypot(w.x - x, w.y - y);
        if (d < bd) { bd = d; best = w; }
      }
      if (best) setSelected(best.word);
    },
    scales: {
      x: {
        type: "linear" as const,
        min: BOUNDS.xMin, max: BOUNDS.xMax,
        title: { display: true, text: "semantic dimension 1", color: "#ffde59", font: { size: 13 } },
        ticks: { color: "#9a9a9a" },
        grid: { color: "rgba(255,255,255,0.06)" },
      },
      y: {
        type: "linear" as const,
        min: BOUNDS.yMin, max: BOUNDS.yMax,
        title: { display: true, text: "semantic dimension 2", color: "#ffde59", font: { size: 13 } },
        ticks: { color: "#9a9a9a" },
        grid: { color: "rgba(255,255,255,0.06)" },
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
        callbacks: {
          label: (ctx: { raw: unknown }) => {
            const p = ctx.raw as WordPoint;
            return p.word ? `${p.word}  (${p.x}, ${p.y})` : "";
          },
        },
      },
    },
  };

  // serif italic, matching the "step by step" treatment used elsewhere
  const stepStyle: React.CSSProperties = {
    color: "#f5f5f5",
    fontStyle: "italic",
    fontFamily: "Georgia, serif",
    fontWeight: 400,
    fontSize: 16,
  };
  const numSpan = (n: number) => (
    <span style={{ color: "#ffde59", fontFamily: "var(--font-lexend), sans-serif", fontStyle: "normal" }}>
      {parseFloat(n.toFixed(1))}
    </span>
  );

  const wordOptions = (
    <>
      {CATS.map((cat) => (
        <optgroup key={cat.key} label={cat.label}>
          {WORDS.filter((w) => w.cat === cat.key).map((w) => (
            <option key={w.word} value={w.word}>{w.word}</option>
          ))}
        </optgroup>
      ))}
    </>
  );

  const selectStyle: React.CSSProperties = {
    background: "#525252",
    color: "#f5f5f5",
    border: "1px solid #666",
    borderRadius: 8,
    padding: "6px 8px",
    fontSize: 14,
    cursor: "pointer",
  };

  // --- Dimension explorer: rotate the vector in real 3D, then walk it axis by axis ---
  const effYaw = dims >= 3 ? yaw : 0;       // 1D/2D stay flat & front-facing
  const effPitch = dims >= 3 ? pitch : 0;
  const cosY = Math.cos(effYaw), sinY = Math.sin(effYaw);
  const cosP = Math.cos(effPitch), sinP = Math.sin(effPitch);
  const proj = (x: number, y: number, z: number) => {
    const X = x - DIM_HALF, Y = y - DIM_HALF, Z = z - DIM_HALF;
    const x1 = X * cosY + Z * sinY;      // yaw about the vertical axis
    const z1 = -X * sinY + Z * cosY;
    const y2 = Y * cosP - z1 * sinP;     // pitch about the horizontal axis
    return { sx: DIM_MIDX + x1 * DIM_SCALE, sy: DIM_MIDY - y2 * DIM_SCALE };
  };
  const cx = coords.x;
  const cy = dims >= 2 ? coords.y : 0;
  const cz = dims >= 3 ? coords.z : 0;
  const dA = proj(0, 0, 0);     // origin
  const dB = proj(cx, 0, 0);    // after walking x
  const dC = proj(cx, cy, 0);   // after walking y
  const dD = proj(cx, cy, cz);  // after walking z
  const dPt = dims === 1 ? dB : dims === 2 ? dC : dD;
  const dPtColor = dims >= 4 ? wColour(coords.w) : "#ffde59";
  const dPtR = dims >= 4 ? 6 + (coords.w / DIM_RANGE) * 7 : 7;
  const xEnd = proj(DIM_RANGE, 0, 0);
  const yEnd = proj(0, DIM_RANGE, 0);
  const zEnd = proj(0, 0, DIM_RANGE);
  const cubeEdges = dims >= 3 ? CUBE_EDGES.map(([i, j]) => ({ a: proj(...CUBE_CORNERS[i]), b: proj(...CUBE_CORNERS[j]) })) : [];
  const dimComponents = [
    { axis: "x", value: coords.x, color: "#ff6b6b", set: (v: number) => setCoords((s) => ({ ...s, x: v })) },
    { axis: "y", value: coords.y, color: "#5b9cff", set: (v: number) => setCoords((s) => ({ ...s, y: v })) },
    { axis: "z", value: coords.z, color: "#34d399", set: (v: number) => setCoords((s) => ({ ...s, z: v })) },
    { axis: "w", value: coords.w, color: wColour(coords.w), set: (v: number) => setCoords((s) => ({ ...s, w: v })) },
  ].slice(0, dims);
  const dimBlurb = [
    "A single number is just a position on a line — one axis, one degree of freedom.",
    "Two numbers [x, y] pin a point onto a flat plane — exactly the kind of map above.",
    "A third number lifts the point off the plane into depth. Still drawable… just.",
    "A fourth number has no axis left to draw, so we encode it as colour. The maths doesn't mind at all.",
  ][dims - 1];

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
            <h1 className="text-2xl font-bold" style={{ color: "#ffde59" }}>Word Embeddings</h1>
            <p className="text-sm font-light" style={{ color: "#999" }}>
              {mode === "neighbours"
                ? <>Words become points in space — click any dot to find its <span style={{ color: "#ffde59" }}>nearest neighbours</span> in meaning</>
                : <>Meaning becomes direction — watch <span style={{ color: "#ffde59" }}>king − man + woman</span> land on <span style={{ color: "#34d399" }}>queen</span></>}
            </p>
          </div>
          <div className="text-xs px-3 py-1 rounded-full font-medium" style={{ background: "#525252", color: "#ffde59", border: "1px solid #e6c73a" }}>
            NLP Demo
          </div>
        </div>
      </header>

      <div className="flex-1 max-w-6xl w-full mx-auto px-8 py-6 flex flex-col gap-6">
        {/* ---- From a line to hundreds of axes ---- */}
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-bold" style={{ color: "#ffde59" }}>What is a “dimension”, really?</h2>
          <p className="text-sm font-light" style={{ color: "#999" }}>
            Every word in the map below is just a list of numbers. Each number is one coordinate along one axis — add a number, add an axis.
          </p>
        </div>

        <div className="flex flex-col lg:flex-row gap-6">
          {/* 3D stage — drag to orbit once you reach 3D */}
          <div
            className="flex-1 rounded-xl p-4 flex items-center justify-center select-none"
            style={{ background: "#4a4a4a", border: "1px solid #5a5a5a", minHeight: 380, cursor: dims >= 3 ? "grab" : "default", touchAction: "none" }}
            onPointerDown={onDragStart}
            onPointerMove={onDragMove}
            onPointerUp={onDragEnd}
            onPointerLeave={onDragEnd}
          >
            <svg viewBox="0 0 460 360" style={{ width: "100%", maxWidth: 520 }}>
              <defs>
                <linearGradient id="wgrad" x1="0" y1="1" x2="0" y2="0">
                  <stop offset="0%" stopColor="hsl(210,65%,60%)" />
                  <stop offset="100%" stopColor="hsl(0,65%,60%)" />
                </linearGradient>
              </defs>

              {/* bounding cube — gives the rotation real depth */}
              {cubeEdges.map((e, i) => (
                <line key={i} x1={e.a.sx} y1={e.a.sy} x2={e.b.sx} y2={e.b.sy} stroke="rgba(255,255,255,0.12)" strokeWidth={1} />
              ))}

              {/* axes — one per active dimension */}
              <line x1={dA.sx} y1={dA.sy} x2={xEnd.sx} y2={xEnd.sy} stroke="#ff6b6b" strokeWidth={2} />
              <text x={xEnd.sx + 8} y={xEnd.sy + 5} fill="#ff6b6b" fontSize={13} fontWeight={600}>x</text>
              {dims >= 2 && (
                <>
                  <line x1={dA.sx} y1={dA.sy} x2={yEnd.sx} y2={yEnd.sy} stroke="#5b9cff" strokeWidth={2} />
                  <text x={yEnd.sx - 4} y={yEnd.sy - 8} fill="#5b9cff" fontSize={13} fontWeight={600}>y</text>
                </>
              )}
              {dims >= 3 && (
                <>
                  <line x1={dA.sx} y1={dA.sy} x2={zEnd.sx} y2={zEnd.sy} stroke="#34d399" strokeWidth={2} />
                  <text x={zEnd.sx + 8} y={zEnd.sy - 2} fill="#34d399" fontSize={13} fontWeight={600}>z</text>
                </>
              )}

              {/* staircase — one dashed leg per coordinate */}
              <line x1={dA.sx} y1={dA.sy} x2={dB.sx} y2={dB.sy} stroke="#ff6b6b" strokeWidth={2.5} strokeDasharray="5 4" />
              {dims >= 2 && <line x1={dB.sx} y1={dB.sy} x2={dC.sx} y2={dC.sy} stroke="#5b9cff" strokeWidth={2.5} strokeDasharray="5 4" />}
              {dims >= 3 && <line x1={dC.sx} y1={dC.sy} x2={dD.sx} y2={dD.sy} stroke="#34d399" strokeWidth={2.5} strokeDasharray="5 4" />}

              {/* origin + the point itself */}
              <circle cx={dA.sx} cy={dA.sy} r={3} fill="#888" />
              <circle cx={dPt.sx} cy={dPt.sy} r={dPtR} fill={dPtColor} stroke="#f5f5f5" strokeWidth={2} />

              {dims >= 3 && <text x={DIM_MIDX} y={350} fill="#777" fontSize={11} textAnchor="middle">drag to rotate</text>}

              {/* the 4th dimension, shown as colour */}
              {dims >= 4 && (
                <>
                  <rect x={378} y={90} width={14} height={150} rx={3} fill="url(#wgrad)" stroke="#5a5a5a" />
                  <text x={385} y={82} fill="#ccc" fontSize={11} textAnchor="middle">w</text>
                  <text x={398} y={98} fill="#888" fontSize={10}>{DIM_RANGE}</text>
                  <text x={398} y={238} fill="#888" fontSize={10}>0</text>
                  <line x1={376} y1={240 - (coords.w / DIM_RANGE) * 150} x2={394} y2={240 - (coords.w / DIM_RANGE) * 150} stroke="#f5f5f5" strokeWidth={2} />
                </>
              )}
            </svg>
          </div>

          {/* Controls */}
          <div className="rounded-xl flex flex-col overflow-hidden" style={{ background: "#383838", border: "1px solid #5a5a5a", width: "100%", maxWidth: 340 }}>
            {/* dimension selector */}
            <div className="flex" style={{ borderBottom: "1px solid #4a4a4a" }}>
              {[1, 2, 3, 4].map((d) => (
                <button
                  key={d}
                  onClick={() => setDims(d)}
                  className="flex-1 py-3 text-sm font-semibold transition-all"
                  style={{
                    background: dims === d ? "#4a4a4a" : "transparent",
                    color: dims === d ? "#ffde59" : "#888",
                    cursor: "pointer",
                    borderBottom: dims === d ? "2px solid #ffde59" : "2px solid transparent",
                  }}
                >
                  {d}D
                </button>
              ))}
            </div>

            {/* the vector */}
            <div className="px-6 py-5 flex flex-col gap-2" style={{ borderBottom: "1px solid #4a4a4a" }}>
              <span className="text-sm font-semibold">This point&apos;s vector</span>
              <div className="text-2xl font-bold tabular-nums" style={{ fontFamily: "var(--font-lexend), sans-serif" }}>
                <span style={{ color: "#777" }}>[ </span>
                {dimComponents.map((comp, i) => (
                  <span key={comp.axis}>
                    <span style={{ color: comp.color }}>{comp.value}</span>
                    {i < dimComponents.length - 1 && <span style={{ color: "#777" }}>, </span>}
                  </span>
                ))}
                <span style={{ color: "#777" }}> ]</span>
              </div>
              <span className="text-xs font-light" style={{ color: "#777" }}>
                {dims} number{dims > 1 ? "s" : ""} → {dims} ax{dims > 1 ? "es" : "is"}
              </span>
            </div>

            {/* one slider per coordinate */}
            <div className="px-6 py-5 flex flex-col gap-4" style={{ borderBottom: "1px solid #4a4a4a" }}>
              {dimComponents.map((comp) => (
                <div key={comp.axis} className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-semibold" style={{ color: comp.color }}>{comp.axis}</span>
                    <span className="tabular-nums font-light" style={{ color: "#ccc" }}>{comp.value}</span>
                  </div>
                  <input
                    type="range" min={0} max={DIM_RANGE} step={1} value={comp.value}
                    onChange={(e) => comp.set(parseInt(e.target.value))}
                    style={{ accentColor: comp.color, cursor: "pointer" }}
                  />
                </div>
              ))}
            </div>

            {/* takeaway */}
            <div className="px-6 py-5 flex flex-col gap-3">
              <p className="text-sm font-light leading-relaxed" style={{ color: "#ccc" }}>{dimBlurb}</p>
              <div className="rounded-lg px-4 py-3" style={{ background: "rgba(255,222,89,0.08)", border: "1px solid rgba(255,222,89,0.35)" }}>
                <p className="text-xs font-light leading-relaxed" style={{ color: "#d4d4d4" }}>
                  Real word embeddings have <span style={{ color: "#ffde59", fontWeight: 600 }}>300+ numbers</span> per word — 300 axes. You can&apos;t picture it, but distance and direction work exactly like they do here. That&apos;s why the map below had to be <span style={{ color: "#aaa" }}>flattened to 2D</span> just so we could see it.
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-col lg:flex-row gap-6" style={{ minHeight: 480 }}>
          {/* Chart */}
          <div
            className="flex-1 rounded-xl p-4"
            style={{ background: "#4a4a4a", border: "1px solid #5a5a5a", minHeight: 460, cursor: mode === "neighbours" ? "crosshair" : "default" }}
          >
            <Chart type="scatter" data={chartData} options={chartOptions} plugins={[wordPlugin]} />
          </div>

          {/* Controls panel */}
          <div className="rounded-xl flex flex-col overflow-hidden" style={{ background: "#383838", border: "1px solid #5a5a5a", width: "100%", maxWidth: 340 }}>
            {/* Mode tabs */}
            <div className="flex" style={{ borderBottom: "1px solid #4a4a4a" }}>
              {([["neighbours", "Neighbours"], ["analogy", "Analogy"]] as const).map(([m, label]) => (
                <button
                  key={m}
                  onClick={() => setMode(m)}
                  className="flex-1 py-3 text-sm font-semibold transition-all"
                  style={{
                    background: mode === m ? "#4a4a4a" : "transparent",
                    color: mode === m ? "#ffde59" : "#888",
                    cursor: "pointer",
                    borderBottom: mode === m ? "2px solid #ffde59" : "2px solid transparent",
                  }}
                >
                  {label}
                </button>
              ))}
            </div>

            {mode === "neighbours" ? (
              <>
                <div className="px-6 py-5 flex flex-col gap-3" style={{ borderBottom: "1px solid #4a4a4a" }}>
                  <span className="text-sm font-semibold">Pick a word</span>
                  <select
                    value={selected ?? ""}
                    onChange={(e) => setSelected(e.target.value)}
                    style={selectStyle}
                  >
                    {wordOptions}
                  </select>
                  <p className="text-xs font-light" style={{ color: "#777" }}>…or click any dot on the map.</p>
                </div>

                <div className="px-6 py-5 flex flex-col gap-4" style={{ borderBottom: "1px solid #4a4a4a" }}>
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold">Neighbours to show</span>
                    <span className="text-lg font-bold tabular-nums px-2.5 py-0.5 rounded-lg" style={{ background: "#525252", color: "#ffde59" }}>
                      k = {k}
                    </span>
                  </div>
                  <input
                    type="range" min={1} max={6} step={1} value={k}
                    onChange={(e) => setK(parseInt(e.target.value))}
                    style={{ accentColor: "#ffde59", cursor: "pointer" }}
                  />
                </div>

                <div className="px-6 py-5 flex flex-col gap-3">
                  <span className="text-sm font-semibold">Closest in meaning</span>
                  {selected ? (
                    <div className="flex flex-col gap-1.5">
                      {neighbours.map((n, i) => (
                        <div key={n.word} className="flex items-center gap-2.5 text-sm">
                          <span className="text-xs tabular-nums font-light" style={{ color: "#666", minWidth: 16 }}>{i + 1}.</span>
                          <span className="w-2.5 h-2.5 rounded-full" style={{ background: catColor(n.cat) }} />
                          <span className="font-light flex-1" style={{ color: "#ddd" }}>{n.word}</span>
                          <span className="text-xs tabular-nums font-light" style={{ color: "#888" }}>d = {n.dist.toFixed(1)}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs font-light" style={{ color: "#555" }}>Pick a word to see its neighbours.</p>
                  )}
                  <p className="text-xs font-light leading-relaxed mt-1" style={{ color: "#777" }}>
                    Distance here is plain Euclidean — the same metric from the KNN lesson. Real embeddings usually rank by <span style={{ color: "#aaa" }}>cosine similarity</span> instead.
                  </p>
                </div>
              </>
            ) : (
              <>
                <div className="px-6 py-5 flex flex-col gap-3" style={{ borderBottom: "1px solid #4a4a4a" }}>
                  <span className="text-sm font-semibold">Build an analogy</span>
                  <div className="flex items-center gap-2 flex-wrap">
                    <select value={a} onChange={(e) => setA(e.target.value)} style={selectStyle}>{wordOptions}</select>
                    <span style={{ color: "#ffde59", fontWeight: 700 }}>−</span>
                    <select value={b} onChange={(e) => setB(e.target.value)} style={selectStyle}>{wordOptions}</select>
                    <span style={{ color: "#ffde59", fontWeight: 700 }}>+</span>
                    <select value={c} onChange={(e) => setC(e.target.value)} style={selectStyle}>{wordOptions}</select>
                  </div>
                  <div className="flex flex-col gap-1.5 mt-1">
                    <span className="text-xs font-light" style={{ color: "#777" }}>Try one:</span>
                    <div className="flex flex-wrap gap-1.5">
                      {PRESETS.map((p) => (
                        <button
                          key={`${p.a}-${p.b}-${p.c}`}
                          onClick={() => { setA(p.a); setB(p.b); setC(p.c); }}
                          className="text-xs font-medium px-2.5 py-1 rounded-md transition-all"
                          style={{ background: "#525252", color: "#ccc", border: "1px solid #666", cursor: "pointer" }}
                        >
                          {p.a} − {p.b} + {p.c}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="px-6 py-5 flex flex-col gap-4" style={{ borderBottom: "1px solid #4a4a4a" }}>
                  <span className="text-sm font-semibold">It&apos;s just vector maths</span>
                  <div className="flex flex-col gap-2.5">
                    <span style={stepStyle}>
                      {a} ({numSpan(analogy.va.x)}, {numSpan(analogy.va.y)})
                    </span>
                    <span style={stepStyle}>
                      − {b} ({numSpan(analogy.vb.x)}, {numSpan(analogy.vb.y)})
                    </span>
                    <span style={stepStyle}>
                      + {c} ({numSpan(analogy.vc.x)}, {numSpan(analogy.vc.y)})
                    </span>
                    <span style={stepStyle}>
                      = ({numSpan(analogy.target.x)}, {numSpan(analogy.target.y)})
                    </span>
                  </div>
                  <div
                    className="rounded-lg px-4 py-3 flex items-center justify-between"
                    style={{ background: `${catColor(analogy.predicted.cat)}1a`, border: `1px solid ${catColor(analogy.predicted.cat)}59` }}
                  >
                    <span className="text-sm font-light" style={{ color: "#ccc" }}>nearest word →</span>
                    <span className="text-base font-semibold" style={{ color: catColor(analogy.predicted.cat) }}>{analogy.predicted.word}</span>
                  </div>
                </div>

                <div className="px-6 py-5">
                  <p className="text-xs font-light leading-relaxed" style={{ color: "#777" }}>
                    The two yellow arrows are the <span style={{ color: "#aaa" }}>same vector</span> — the relationship <span style={{ color: "#ffde59" }}>{b} → {a}</span> applied at <span style={{ color: "#ffde59" }}>{c}</span>. They form a parallelogram, which is why the analogy lands where it does.
                  </p>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
