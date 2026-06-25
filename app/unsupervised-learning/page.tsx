"use client";

import { useState, useRef, useMemo, useCallback, useEffect } from "react";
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

interface Point {
  x: number;
  y: number;
  name?: string;
}
interface Centroid {
  x: number;
  y: number;
}

// One colour per cluster — the algorithm invents these groups, the data has no labels.
const CLUSTER_COLORS = ["#ff6b6b", "#5b9cff", "#34d399", "#fbbf24", "#c084fc", "#f472b6"];

export default function UnsupervisedLearning() {
  const [dataPoints, setDataPoints] = useState<Point[]>([]);
  const [fileName, setFileName] = useState<string | null>(null);
  const [xLabel, setXLabel] = useState("X");
  const [yLabel, setYLabel] = useState("Y");
  const [error, setError] = useState<string | null>(null);
  const [k, setK] = useState(3);
  const [centroids, setCentroids] = useState<Centroid[]>([]);
  const [assignments, setAssignments] = useState<number[]>([]);
  const [phase, setPhase] = useState<"seed" | "assign" | "move">("assign");
  const [seedQueue, setSeedQueue] = useState<number[]>([]); // the random points becoming centroids
  const [iteration, setIteration] = useState(0);
  const [converged, setConverged] = useState(false);
  const [running, setRunning] = useState(false);
  const [speed, setSpeed] = useState(1800); // ms per half-step — default Slow for class demos
  const [showLinks, setShowLinks] = useState(true);
  const [granular, setGranular] = useState(true); // assign points one-by-one for teaching
  const [cursor, setCursor] = useState(-1); // index of the next point to assign in a slow sweep
  const [activeIdx, setActiveIdx] = useState(-1); // the point currently highlighted in yellow
  const [lastAction, setLastAction] = useState<"assign" | "move">("assign"); // drives glide vs snap
  const fileInputRef = useRef<HTMLInputElement>(null);

  const started = centroids.length > 0; // centroids have been planted
  const anyAssigned = assignments.some((a) => a >= 0); // at least one point has a colour
  const fullyAssigned = assignments.length > 0 && assignments.every((a) => a >= 0);

  // While we're about to assign, show the round we're entering; while moving, the one we're in.
  const displayIteration = phase === "assign" ? iteration + 1 : iteration;

  // ── Assignment: every point joins its nearest centroid (plain Euclidean distance) ──
  const assignTo = useCallback(
    (cs: Centroid[]) =>
      dataPoints.map((p) => {
        let best = 0;
        let bestDist = Infinity;
        cs.forEach((c, ci) => {
          const d = (p.x - c.x) ** 2 + (p.y - c.y) ** 2;
          if (d < bestDist) {
            bestDist = d;
            best = ci;
          }
        });
        return best;
      }),
    [dataPoints]
  );

  // The nearest centroid to a single point, plus the distance to every centroid —
  // this is exactly what the slow, one-by-one assignment shows on screen.
  const nearestOf = useCallback(
    (p: Point) => {
      let best = 0;
      let bestDist = Infinity;
      const dists = centroids.map((c, ci) => {
        const d = Math.hypot(p.x - c.x, p.y - c.y);
        if (d < bestDist) {
          bestDist = d;
          best = ci;
        }
        return d;
      });
      return { best, dists };
    },
    [centroids]
  );

  // The point glowing yellow right now — during seeding (becoming a centroid) or assigning.
  const activePoint = activeIdx >= 0 ? dataPoints[activeIdx] : null;

  // Live read-out for an ASSIGNED point: which centroids it compared and which it picked.
  // Only during the assign phase — seeding has no distances to compare.
  const activeInfo = useMemo(() => {
    if (phase !== "assign" || activeIdx < 0 || !centroids.length || !dataPoints[activeIdx]) return null;
    const p = dataPoints[activeIdx];
    const dists = centroids.map((c) => Math.hypot(p.x - c.x, p.y - c.y));
    return { point: p, dists, chosen: assignments[activeIdx] ?? -1 };
  }, [phase, activeIdx, centroids, dataPoints, assignments]);

  // Inertia = total squared distance from every ASSIGNED point to its centroid. K-Means shrinks this.
  const inertia = useMemo(() => {
    let sum = 0;
    for (let i = 0; i < dataPoints.length; i++) {
      const a = assignments[i];
      if (a == null || a < 0) continue;
      const c = centroids[a];
      sum += (dataPoints[i].x - c.x) ** 2 + (dataPoints[i].y - c.y) ** 2;
    }
    return sum;
  }, [dataPoints, centroids, assignments]);

  const clusterSizes = useMemo(() => {
    const counts = new Array(centroids.length).fill(0);
    for (const a of assignments) if (a >= 0) counts[a]++;
    return counts;
  }, [assignments, centroids.length]);

  // Clear back to a "ready" state — grey, unlabelled points with no centroids yet.
  const reset = useCallback(() => {
    setCentroids([]);
    setAssignments([]);
    setSeedQueue([]);
    setPhase("seed");
    setCursor(-1);
    setActiveIdx(-1);
    setLastAction("assign");
    setIteration(0);
    setConverged(false);
    setRunning(false);
  }, []);

  // Animated Forgy seeding: choose k random points to BECOME the centroids, then reveal them one
  // at a time (each chosen point flashes yellow → turns into a centroid). Auto-plays the whole loop.
  const beginSeeding = useCallback((points: Point[], kk: number) => {
    const idxs = [...points.keys()];
    for (let i = idxs.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [idxs[i], idxs[j]] = [idxs[j], idxs[i]];
    }
    const queue = idxs.slice(0, kk);
    setSeedQueue(queue);
    // Drop the FIRST centroid immediately so the controls switch in; the rest animate in.
    setCentroids([{ x: points[queue[0]].x, y: points[queue[0]].y }]);
    setActiveIdx(queue[0]);
    setAssignments([]);
    setPhase("seed");
    setCursor(-1);
    setLastAction("assign");
    setIteration(0);
    setConverged(false);
    setRunning(true);
  }, []);

  // One step of the loop. In bulk mode each call is a whole phase (assign-all, then move).
  // In granular mode the assign phase is broken into one point per call: the point lights up,
  // measures its distance to every centroid, and joins the nearest — then the cursor advances.
  const advance = useCallback(() => {
    if (!started || !dataPoints.length || converged) return;

    if (phase === "seed") {
      // ── Reveal the random starting centroids one at a time ──
      const placed = centroids.length;
      if (placed >= seedQueue.length) {
        // All k centroids picked → start assigning points to them.
        setActiveIdx(-1);
        setPhase("assign");
        setCursor(-1);
        return;
      }
      const idx = seedQueue[placed];
      setCentroids([...centroids, { x: dataPoints[idx].x, y: dataPoints[idx].y }]);
      setActiveIdx(idx); // the chosen point glows yellow as it becomes a centroid
      setLastAction("assign");
      return;
    }

    if (phase === "assign" && granular) {
      // ── Slow assign: decide a single point, highlight it, then step the cursor ──
      const n = dataPoints.length;
      let cur = cursor;
      let base = assignments;
      if (cur < 0) {
        // Begin a fresh sweep. First time ever → start everyone grey (-1).
        cur = 0;
        if (base.length === 0) base = new Array(n).fill(-1);
      }
      if (cur >= n) {
        // Every point decided (the last one had its moment) → close the round, go to move.
        setActiveIdx(-1);
        setCursor(-1);
        setIteration((i) => i + 1);
        setPhase("move");
        return;
      }
      const { best } = nearestOf(dataPoints[cur]);
      const next = base.slice();
      next[cur] = best;
      setAssignments(next);
      setActiveIdx(cur); // keep this point lit until the next click (its decision is visible)
      setLastAction("assign");
      setCursor(cur + 1); // reaches n after the last point → next click closes the round
      return;
    }

    if (phase === "assign") {
      // ── Bulk assign: every point picks its nearest centroid at once ──
      setAssignments(assignTo(centroids));
      setActiveIdx(-1);
      setLastAction("assign");
      setIteration((i) => i + 1);
      setPhase("move");
      return;
    }

    // ── Move: each centroid slides to the mean of its members; converge when nothing moves ──
    const nextCentroids = centroids.map((c, ci) => {
      const members = dataPoints.filter((_, pi) => assignments[pi] === ci);
      if (!members.length) return c; // empty cluster: leave the centroid where it is
      return {
        x: members.reduce((s, p) => s + p.x, 0) / members.length,
        y: members.reduce((s, p) => s + p.y, 0) / members.length,
      };
    });
    const moved = Math.max(
      ...nextCentroids.map((c, i) => Math.hypot(c.x - centroids[i].x, c.y - centroids[i].y))
    );
    setCentroids(nextCentroids);
    setActiveIdx(-1);
    setLastAction("move");
    setPhase("assign");
    if (moved < 1e-3) {
      setConverged(true);
      setRunning(false);
    }
  }, [started, phase, granular, cursor, centroids, seedQueue, assignments, dataPoints, converged, assignTo, nearestOf]);

  // Auto-run: advance until convergence. Per-point assign ticks fast; phases use the chosen pace.
  useEffect(() => {
    if (!running) return;
    if (converged) {
      setRunning(false);
      return;
    }
    const sweeping = granular && phase === "assign";
    // Per-point adds run quicker than a full half-step, but slow enough to follow each one join.
    const delay = sweeping ? Math.max(160, Math.round(speed / 4)) : speed;
    const id = setTimeout(advance, delay);
    return () => clearTimeout(id);
  }, [running, converged, advance, speed, granular, phase]);

  const toggleGranular = (on: boolean) => {
    setGranular(on);
    setRunning(false);
    setCursor(-1);
    setActiveIdx(-1);
  };

  const changeK = (kk: number) => {
    setK(kk);
    if (started) reset(); // back to "ready" — press Pick to re-seed with the new k
  };

  const parseCSV = (csv: string, sourceName: string) => {
    Papa.parse(csv, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        const rows = results.data as Record<string, string>[];
        if (!rows.length) {
          setError("CSV is empty.");
          return;
        }
        const keys = Object.keys(rows[0]);
        const numericKeys = keys.filter((kk) =>
          rows.every((r) => r[kk] === "" || !isNaN(parseFloat(r[kk])))
        );
        const textKeys = keys.filter((kk) => !numericKeys.includes(kk));
        if (numericKeys.length < 2) {
          setError("CSV must have at least two numeric columns.");
          return;
        }
        const [xKey, yKey] = numericKeys;
        const nameKey = textKeys[0]; // optional — used only for tooltips
        const points: Point[] = [];
        for (const row of rows) {
          const x = parseFloat(row[xKey]);
          const y = parseFloat(row[yKey]);
          if (!isNaN(x) && !isNaN(y))
            points.push({ x, y, name: nameKey ? row[nameKey] : undefined });
        }
        if (!points.length) {
          setError("No valid numeric rows found.");
          return;
        }
        setXLabel(xKey);
        setYLabel(yKey);
        setDataPoints(points);
        setFileName(sourceName);
        // Start fresh & unlabelled — the learner clicks "Pick centroids" to begin seeding.
        setCentroids([]);
        setAssignments([]);
        setSeedQueue([]);
        setPhase("seed");
        setCursor(-1);
        setActiveIdx(-1);
        setIteration(0);
        setConverged(false);
        setRunning(false);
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
    const res = await fetch("/examples/kmeans-customers.csv");
    if (!res.ok) {
      setError("Could not load example file.");
      return;
    }
    parseCSV(await res.text(), "kmeans-customers.csv");
  };
  const onFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleFile(file);
  };
  const onDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file) handleFile(file);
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

  const chartData = {
    datasets: [
      // Not-yet-assigned points stay grey & unlabelled (all of them before the first assign,
      // and the still-undecided ones during a slow one-by-one sweep).
      ...(dataPoints.some((_, pi) => !(assignments[pi] >= 0))
        ? [
            {
              type: "scatter" as const,
              label: "Unassigned",
              data: dataPoints.filter((_, pi) => !(assignments[pi] >= 0)),
              backgroundColor: "#9ca3af",
              pointRadius: 6,
              pointHoverRadius: 8,
              borderColor: "rgba(255,255,255,0.5)",
              borderWidth: 1,
            },
          ]
        : []),
      // Assigned points are coloured by the cluster they currently belong to.
      ...(anyAssigned
        ? centroids.map((_, ci) => ({
            type: "scatter" as const,
            label: `Cluster ${ci + 1}`,
            data: dataPoints.filter((_, pi) => assignments[pi] === ci),
            backgroundColor: CLUSTER_COLORS[ci % CLUSTER_COLORS.length],
            pointRadius: 6,
            pointHoverRadius: 8,
            borderColor: "rgba(255,255,255,0.6)",
            borderWidth: 1,
          }))
        : []),
      // Faint spokes from each assigned point to its centroid make the "assignment" visible.
      ...(showLinks
        ? dataPoints
            .map((p, pi) => ({ p, pi, a: assignments[pi] }))
            .filter(({ a }) => a >= 0)
            .map(({ p, pi, a }) => {
              const c = centroids[a];
              return {
                type: "line" as const,
                label: `_link${pi}`,
                data: [
                  { x: p.x, y: p.y },
                  { x: c.x, y: c.y },
                ],
                borderColor: `${CLUSTER_COLORS[a % CLUSTER_COLORS.length]}40`,
                borderWidth: 1,
                pointRadius: 0,
                tension: 0,
                backgroundColor: "transparent",
              };
            })
        : []),
      // Slow assign: dashed lines from the highlighted point to EVERY centroid — the distances
      // it's comparing. The chosen (nearest) one is solid and coloured; the rest are faint.
      ...(activeInfo
        ? centroids.map((c, ci) => {
            const chosen = ci === activeInfo.chosen;
            return {
              type: "line" as const,
              label: `_cmp${ci}`,
              data: [
                { x: activeInfo.point.x, y: activeInfo.point.y },
                { x: c.x, y: c.y },
              ],
              borderColor: chosen ? CLUSTER_COLORS[ci % CLUSTER_COLORS.length] : "rgba(255,255,255,0.3)",
              borderWidth: chosen ? 3 : 1.5,
              borderDash: chosen ? [] : [5, 4],
              pointRadius: 0,
              tension: 0,
              backgroundColor: "transparent",
            };
          })
        : []),
      // The yellow highlight on the point in focus. During seeding it's a ring AROUND the new
      // centroid diamond ("this point becomes a centroid"); during assign it's a filled dot.
      ...(activePoint
        ? [
            {
              type: "scatter" as const,
              label: "_active",
              data: [activePoint],
              backgroundColor: phase === "seed" ? "transparent" : "#ffde59",
              pointRadius: phase === "seed" ? 20 : 8,
              pointHoverRadius: phase === "seed" ? 20 : 8,
              borderColor: phase === "seed" ? "#ffde59" : "#fff8d6",
              borderWidth: phase === "seed" ? 3 : 3,
            },
          ]
        : []),
      // The centroids themselves — big diamonds, the "centre of gravity" of each cluster.
      ...(started
        ? [
            {
              type: "scatter" as const,
              label: "Centroids",
              data: centroids,
              backgroundColor: centroids.map((_, i) => CLUSTER_COLORS[i % CLUSTER_COLORS.length]),
              pointRadius: 15,
              pointHoverRadius: 16,
              pointStyle: "rectRot" as const,
              borderColor: "#f5f5f5",
              borderWidth: 3,
            },
          ]
        : []),
    ],
  };

  // Centroids should GLIDE after a move; everything else (recolour, highlight) snaps so the
  // one-by-one sweep stays crisp. Key the duration on the action that produced this frame.
  const animMs = lastAction === "move" ? Math.max(250, Math.min(900, speed - 200)) : 120;

  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    animation: { duration: animMs },
    scales: {
      x: {
        type: "linear" as const,
        min: bounds.xMin,
        max: bounds.xMax,
        title: { display: true, text: xLabel, color: "#ffde59", font: { size: 13 } },
        ticks: { color: "#d4d4d4" },
        grid: { color: "rgba(255,255,255,0.07)" },
      },
      y: {
        type: "linear" as const,
        min: bounds.yMin,
        max: bounds.yMax,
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
        filter: (item: { dataset: { label?: string } }) => !item.dataset.label?.startsWith("_"),
        callbacks: {
          label: (ctx: { raw: unknown; dataset: { label?: string } }) => {
            const pt = ctx.raw as Point;
            if (ctx.dataset.label === "Centroids")
              return `Centroid (${pt.x.toFixed(1)}, ${pt.y.toFixed(1)})`;
            if (pt.name) return `${pt.name} (${pt.x}, ${pt.y})`;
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
            <h1 className="text-2xl font-bold" style={{ color: "#ffde59" }}>
              Unsupervised Learning · K-Means
            </h1>
            <p className="text-sm font-light" style={{ color: "#999" }}>
              {dataPoints.length > 0
                ? started
                  ? <>Each point joins its nearest <span style={{ color: "#ffde59" }}>centroid</span> — step the loop and watch the clusters settle</>
                  : <>No labels here — pick {k} random <span style={{ color: "#ffde59" }}>centroids</span> and let the algorithm discover the groups</>
                : "Upload unlabelled data · pick k random centroids · watch clusters emerge"}
            </p>
          </div>
          <div className="text-xs px-3 py-1 rounded-full font-medium" style={{ background: "#525252", color: "#ffde59", border: "1px solid #e6c73a" }}>
            Clustering Demo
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
            <span className="text-xs mt-1 font-light" style={{ color: "#777" }}>Columns: two numeric features (labels are ignored — that&apos;s the point)</span>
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
              <span style={{ color: "#ffde59", fontWeight: 600 }}>{dataPoints.length} points loaded</span>
              {anyAssigned ? (
                centroids.map((_, ci) => (
                  <span key={ci} className="flex items-center gap-2 font-light" style={{ color: "#aaa" }}>
                    <span className="w-2.5 h-2.5 rounded-full inline-block" style={{ background: CLUSTER_COLORS[ci % CLUSTER_COLORS.length] }} />
                    Cluster {ci + 1}: {clusterSizes[ci]}
                  </span>
                ))
              ) : (
                <span className="font-light" style={{ color: "#aaa" }}>{started ? "centroids planted — not assigned yet" : "no labels — yet"}</span>
              )}
            </div>
          )}
        </div>

        {error && (
          <div className="rounded-lg px-4 py-3 text-sm font-light" style={{ background: "#5c2020", border: "1px solid #a83232", color: "#f5c5c5" }}>{error}</div>
        )}

        {/* Narration banner — the big "what's happening right now" strip for the class */}
        {started && (
          <div className="rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center gap-3" style={{ background: "#383838", border: `1px solid ${converged ? "#22c55e59" : "#e6c73a"}` }}>
            <div className="flex items-center gap-3 shrink-0">
              <span className="text-xs font-semibold uppercase tracking-wider px-2.5 py-1 rounded-full whitespace-nowrap" style={{ background: "#525252", color: "#ffde59" }}>
                {phase === "seed" ? "Seeding" : `Iteration ${displayIteration}`}
              </span>
              <div className="flex items-center gap-1.5">
                {phase === "seed" ? (
                  <span className="text-xs font-semibold px-2.5 py-1 rounded-full whitespace-nowrap" style={{ background: "#ffde59", color: "#1a1a1a" }}>
                    Pick centroids
                  </span>
                ) : (
                  (["assign", "move"] as const).map((ph, i) => {
                    const active = !converged && phase === ph;
                    return (
                      <span key={ph} className="flex items-center gap-1.5">
                        {i === 1 && (
                          <svg width="14" height="14" fill="none" stroke="#666" strokeWidth="2" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3" />
                          </svg>
                        )}
                        <span
                          className="text-xs font-semibold px-2.5 py-1 rounded-full whitespace-nowrap transition-all"
                          style={{
                            background: active ? "#ffde59" : "#454545",
                            color: active ? "#1a1a1a" : "#888",
                          }}
                        >
                          {i + 1} · {ph === "assign" ? "Assign" : "Move"}
                        </span>
                      </span>
                    );
                  })
                )}
              </div>
            </div>
            {activeInfo && activeInfo.chosen >= 0 ? (
              <p className="text-sm font-light flex-1" style={{ color: "#ddd" }}>
                <span style={{ color: "#ffde59", fontWeight: 600 }}>{activeInfo.point.name ?? "This point"}</span>
                {" measures "}
                {activeInfo.dists.map((d, ci) => (
                  <span key={ci}>
                    {ci > 0 && ", "}
                    <span style={{ color: ci === activeInfo.chosen ? CLUSTER_COLORS[ci % CLUSTER_COLORS.length] : "#999", fontWeight: ci === activeInfo.chosen ? 600 : 400 }}>
                      {d.toFixed(1)}
                    </span>
                    <span style={{ color: "#666" }}> →C{ci + 1}</span>
                  </span>
                ))}
                {" — nearest is "}
                <span style={{ color: CLUSTER_COLORS[activeInfo.chosen % CLUSTER_COLORS.length], fontWeight: 600 }}>
                  Cluster {activeInfo.chosen + 1}
                </span>
                {", so it joins it."}
              </p>
            ) : (
              <p className="text-sm font-light flex-1" style={{ color: converged ? "#86efac" : "#ddd" }}>
                {converged
                  ? "Converged — no point switched clusters, so the centroids have nowhere left to move."
                  : phase === "seed"
                  ? `Picking the starting centroids: a random point becomes centroid ${centroids.length} of ${seedQueue.length || k}. No maths yet — just k random seeds.`
                  : phase === "assign"
                  ? granular
                    ? "Assign, one point at a time: each point measures its distance to every centroid and joins the nearest."
                    : "Assign: every point joins its nearest centroid, measured by Euclidean distance."
                  : "Move: each centroid slides to the mean position of the points that chose it."}
              </p>
            )}
          </div>
        )}

        {/* Chart + Controls */}
        <div className="flex flex-col lg:flex-row gap-6" style={{ minHeight: 400 }}>
          {/* Chart */}
          <div className="flex-1 rounded-xl p-4" style={{ background: "#4a4a4a", border: "1px solid #5a5a5a", minHeight: 380 }}>
            {dataPoints.length > 0 ? (
              <Chart type="scatter" data={chartData} options={chartOptions} />
            ) : (
              <div className="h-full flex flex-col items-center justify-center gap-3 opacity-30" style={{ minHeight: 360 }}>
                <svg width="52" height="52" fill="none" stroke="#ffde59" strokeWidth="1.2" viewBox="0 0 24 24">
                  <circle cx="7" cy="8" r="2.2" /><circle cx="5" cy="13" r="2.2" /><circle cx="9.5" cy="12" r="2.2" />
                  <circle cx="17" cy="16" r="2.2" /><circle cx="19" cy="11" r="2.2" /><circle cx="15" cy="19" r="2.2" />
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
                <span className="text-sm font-semibold">Number of clusters</span>
                <span
                  className="text-lg font-bold tabular-nums px-2.5 py-0.5 rounded-lg"
                  style={{ background: "#525252", color: "#ffde59" }}
                >
                  k = {k}
                </span>
              </div>
              <input
                type="range" min={2} max={6} step={1} value={k}
                disabled={!dataPoints.length || running}
                onChange={(e) => changeK(parseInt(e.target.value))}
                style={{ accentColor: "#ffde59", cursor: !dataPoints.length || running ? "not-allowed" : "pointer", opacity: !dataPoints.length || running ? 0.4 : 1 }}
              />
              <p className="text-xs font-light" style={{ color: "#777" }}>
                You pick k up front — that&apos;s K-Means&apos; big catch. Try a few and watch the inertia.
              </p>
            </div>

            {/* Run controls */}
            <div className="px-6 py-5 flex flex-col gap-4" style={{ borderBottom: "1px solid #4a4a4a" }}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full" style={{ background: converged ? "#22c55e" : "#ffde59" }} />
                  <span className="text-sm font-semibold">The loop</span>
                </div>
                <span className="text-xs tabular-nums font-light" style={{ color: "#999" }}>
                  iteration {displayIteration}
                </span>
              </div>

              {!started ? (
                <button
                  onClick={() => beginSeeding(dataPoints, k)}
                  disabled={!dataPoints.length}
                  className="py-2.5 rounded-lg text-sm font-semibold transition-all"
                  style={{
                    background: dataPoints.length ? "#ffde59" : "#525252",
                    color: dataPoints.length ? "#1a1a1a" : "#777",
                    cursor: dataPoints.length ? "pointer" : "not-allowed",
                  }}
                >
                  Pick {k} centroids at random ▸
                </button>
              ) : (
                <>
                  {/* One step per click — the label tells you what's next */}
                  <button
                    onClick={advance}
                    disabled={converged || running}
                    className="py-2.5 rounded-lg text-sm font-semibold transition-all"
                    style={{
                      background: converged || running ? "#454545" : "#525252",
                      color: converged || running ? "#777" : "#ffde59",
                      border: "1px solid #666",
                      cursor: converged || running ? "not-allowed" : "pointer",
                    }}
                  >
                    {phase === "seed"
                      ? centroids.length >= seedQueue.length
                        ? "Step ▸ seeds done — to Assign"
                        : `Step ▸ Pick centroid ${centroids.length + 1} / ${seedQueue.length || k}`
                      : phase === "move"
                      ? "Step ▸ Move centroids"
                      : granular
                      ? cursor >= dataPoints.length
                        ? "Step ▸ all assigned — to Move"
                        : `Step ▸ Assign point ${(cursor < 0 ? 0 : cursor) + 1} / ${dataPoints.length}`
                      : "Step ▸ Assign points"}
                  </button>

                  <div className="flex gap-2">
                    <button
                      onClick={() => setRunning((r) => !r)}
                      disabled={converged}
                      className="flex-1 py-2 rounded-lg text-sm font-semibold transition-all"
                      style={{
                        background: converged ? "#454545" : running ? "#525252" : "#ffde59",
                        color: converged ? "#777" : running ? "#ffde59" : "#1a1a1a",
                        border: running ? "1px solid #666" : "none",
                        cursor: converged ? "not-allowed" : "pointer",
                      }}
                    >
                      {running ? "❚❚ Pause" : "▸ Auto-run"}
                    </button>
                    <button
                      onClick={() => beginSeeding(dataPoints, k)}
                      className="px-3 py-2 rounded-lg text-sm font-medium transition-all"
                      style={{ background: "#525252", color: "#ccc", border: "1px solid #666", cursor: "pointer" }}
                    >
                      ↺ Reset
                    </button>
                  </div>

                  {/* Speed — default Slow so a classroom can follow each beat */}
                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs font-light" style={{ color: "#888" }}>Pace (per half-step)</span>
                    <div className="flex gap-1.5">
                      {[
                        { label: "🐢 Slow", ms: 1800 },
                        { label: "Medium", ms: 1000 },
                        { label: "🐇 Fast", ms: 500 },
                      ].map((s) => (
                        <button
                          key={s.ms}
                          onClick={() => setSpeed(s.ms)}
                          className="flex-1 py-1.5 rounded-lg text-xs font-medium transition-all"
                          style={{
                            background: speed === s.ms ? "#5e5e2a" : "#454545",
                            color: speed === s.ms ? "#ffde59" : "#999",
                            border: `1px solid ${speed === s.ms ? "#e6c73a" : "#555"}`,
                            cursor: "pointer",
                          }}
                        >
                          {s.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {converged && (
                    <div
                      className="rounded-lg px-4 py-2.5 flex items-center gap-2 text-sm"
                      style={{ background: "#22c55e1a", border: "1px solid #22c55e59", color: "#86efac" }}
                    >
                      <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                      </svg>
                      Converged in {iteration} iteration{iteration === 1 ? "" : "s"}.
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Inertia */}
            {fullyAssigned && (
              <div className="px-6 py-5 flex flex-col gap-2" style={{ borderBottom: "1px solid #4a4a4a" }}>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold">Inertia</span>
                  <span className="text-sm font-bold tabular-nums" style={{ color: "#ffde59" }}>
                    {inertia.toFixed(0)}
                  </span>
                </div>
                <p className="text-xs font-light" style={{ color: "#777" }}>
                  Total squared distance from each point to its centroid. Every step can only shrink it.
                </p>
              </div>
            )}

            {/* Toggles + recipe */}
            <div className="px-6 py-5 flex flex-col gap-3">
              <label className="flex items-center justify-between text-sm cursor-pointer">
                <span className="font-light" style={{ color: "#ccc" }}>
                  Assign one-by-one
                  <span className="block text-xs" style={{ color: "#777" }}>watch each point pick its centroid</span>
                </span>
                <input
                  type="checkbox"
                  checked={granular}
                  onChange={(e) => toggleGranular(e.target.checked)}
                  style={{ accentColor: "#ffde59", width: 16, height: 16, cursor: "pointer" }}
                />
              </label>
              {anyAssigned && (
                <label className="flex items-center justify-between text-sm cursor-pointer">
                  <span className="font-light" style={{ color: "#ccc" }}>Show assignment spokes</span>
                  <input
                    type="checkbox"
                    checked={showLinks}
                    onChange={(e) => setShowLinks(e.target.checked)}
                    style={{ accentColor: "#ffde59", width: 16, height: 16, cursor: "pointer" }}
                  />
                </label>
              )}
              <span className="text-sm font-semibold">The recipe</span>
              <ol className="flex flex-col gap-1.5 text-xs font-light" style={{ color: "#999" }}>
                <li><span style={{ color: "#ffde59" }}>1.</span> Drop k centroids at random.</li>
                <li><span style={{ color: "#ffde59" }}>2.</span> Assign each point to its nearest centroid.</li>
                <li><span style={{ color: "#ffde59" }}>3.</span> Move each centroid to its cluster&apos;s mean.</li>
                <li><span style={{ color: "#ffde59" }}>4.</span> Repeat 2–3 until nothing moves.</li>
              </ol>
            </div>
          </div>
        </div>

        {/* ── Image colour quantisation — the same K-Means, now on RGB pixels ── */}
        <ImageQuantizer />
      </div>
    </main>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Colour quantisation: run K-Means where every PIXEL is a point in 3-D (R,G,B)
// space and every centroid is a representative colour. k centroids → a k-colour
// palette → repaint each pixel as its nearest centroid. Identical assign→move
// loop to the demo above, just on ~100k points in colour space instead of 93.
// ─────────────────────────────────────────────────────────────────────────────

const Q_WORK_MAX = 420; // longest side we cluster & display at (the source is 3256px)
const Q_MAX_ITERS = 40;
const Q_PACE = 450; // ms between iterations, so the palette visibly settles

const toHex = (v: number) =>
  Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");

// k-means++ seeding: pick colours that are spread apart, for a cleaner palette.
function seedPalette(px: Float32Array, n: number, k: number): Float32Array {
  const cen = new Float32Array(k * 3);
  const first = Math.floor(Math.random() * n);
  cen[0] = px[first * 3];
  cen[1] = px[first * 3 + 1];
  cen[2] = px[first * 3 + 2];
  const best = new Float32Array(n).fill(Infinity);
  for (let c = 1; c < k; c++) {
    const p = (c - 1) * 3;
    let total = 0;
    for (let i = 0; i < n; i++) {
      const dr = px[i * 3] - cen[p];
      const dg = px[i * 3 + 1] - cen[p + 1];
      const db = px[i * 3 + 2] - cen[p + 2];
      const d = dr * dr + dg * dg + db * db;
      if (d < best[i]) best[i] = d;
      total += best[i];
    }
    let r = Math.random() * total;
    let pick = n - 1;
    for (let i = 0; i < n; i++) {
      r -= best[i];
      if (r <= 0) { pick = i; break; }
    }
    cen[c * 3] = px[pick * 3];
    cen[c * 3 + 1] = px[pick * 3 + 1];
    cen[c * 3 + 2] = px[pick * 3 + 2];
  }
  return cen;
}

// Assign: each pixel joins its nearest centroid by squared RGB (Euclidean) distance.
function assignPixels(px: Float32Array, n: number, cen: Float32Array, k: number, assign: Int32Array) {
  for (let i = 0; i < n; i++) {
    const r = px[i * 3], g = px[i * 3 + 1], b = px[i * 3 + 2];
    let best = 0, bd = Infinity;
    for (let c = 0; c < k; c++) {
      const dr = r - cen[c * 3], dg = g - cen[c * 3 + 1], db = b - cen[c * 3 + 2];
      const d = dr * dr + dg * dg + db * db;
      if (d < bd) { bd = d; best = c; }
    }
    assign[i] = best;
  }
}

// Move: each centroid slides to the mean colour of its pixels. Returns how far
// the furthest centroid travelled (to detect convergence) and fills `counts`.
function updatePalette(px: Float32Array, n: number, cen: Float32Array, k: number, assign: Int32Array, counts: Int32Array): number {
  const sums = new Float64Array(k * 3);
  counts.fill(0);
  for (let i = 0; i < n; i++) {
    const c = assign[i];
    sums[c * 3] += px[i * 3];
    sums[c * 3 + 1] += px[i * 3 + 1];
    sums[c * 3 + 2] += px[i * 3 + 2];
    counts[c]++;
  }
  let moved = 0;
  for (let c = 0; c < k; c++) {
    if (!counts[c]) continue; // empty cluster: leave the centroid where it is
    const nr = sums[c * 3] / counts[c];
    const ng = sums[c * 3 + 1] / counts[c];
    const nb = sums[c * 3 + 2] / counts[c];
    const dr = nr - cen[c * 3], dg = ng - cen[c * 3 + 1], db = nb - cen[c * 3 + 2];
    const dist = Math.sqrt(dr * dr + dg * dg + db * db);
    if (dist > moved) moved = dist;
    cen[c * 3] = nr;
    cen[c * 3 + 1] = ng;
    cen[c * 3 + 2] = nb;
  }
  return moved;
}

interface Swatch {
  hex: string;
  share: number;
}

function ImageQuantizer() {
  const [k, setK] = useState(6);
  const [status, setStatus] = useState<"loading" | "idle" | "running" | "done">("loading");
  const [iteration, setIteration] = useState(0);
  const [palette, setPalette] = useState<Swatch[]>([]);

  const originalRef = useRef<HTMLCanvasElement>(null);
  const quantRef = useRef<HTMLCanvasElement>(null);
  const pixelsRef = useRef<Float32Array | null>(null);
  const assignRef = useRef<Int32Array | null>(null);
  const centroidsRef = useRef<Float32Array | null>(null);
  const countsRef = useRef<Int32Array | null>(null);
  const dimRef = useRef({ w: 0, h: 0, n: 0 });
  const iterRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Load the ladybug once, downscale it into a working canvas, cache its pixels.
  useEffect(() => {
    const img = new Image();
    img.src = "/ladybug.png";
    img.onload = () => {
      const scale = Q_WORK_MAX / Math.max(img.width, img.height);
      const w = Math.round(img.width * scale);
      const h = Math.round(img.height * scale);
      const off = document.createElement("canvas");
      off.width = w;
      off.height = h;
      const octx = off.getContext("2d");
      if (!octx) return;
      octx.drawImage(img, 0, 0, w, h);
      const data = octx.getImageData(0, 0, w, h).data;
      const n = w * h;
      const px = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        px[i * 3] = data[i * 4];
        px[i * 3 + 1] = data[i * 4 + 1];
        px[i * 3 + 2] = data[i * 4 + 2];
      }
      pixelsRef.current = px;
      assignRef.current = new Int32Array(n);
      dimRef.current = { w, h, n };
      const oc = originalRef.current;
      if (oc) {
        oc.width = w;
        oc.height = h;
        oc.getContext("2d")?.drawImage(img, 0, 0, w, h);
      }
      const qc = quantRef.current;
      if (qc) {
        qc.width = w;
        qc.height = h;
      }
      setStatus("idle");
    };
    img.onerror = () => setStatus("idle");
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  // Repaint the quantised canvas: every pixel becomes its centroid's colour.
  const paint = useCallback(() => {
    const canvas = quantRef.current;
    const assign = assignRef.current;
    const cen = centroidsRef.current;
    const { w, h, n } = dimRef.current;
    if (!canvas || !assign || !cen || !n) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const img = ctx.createImageData(w, h);
    const out = img.data;
    for (let i = 0; i < n; i++) {
      const c = assign[i];
      out[i * 4] = cen[c * 3];
      out[i * 4 + 1] = cen[c * 3 + 1];
      out[i * 4 + 2] = cen[c * 3 + 2];
      out[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }, []);

  const readPalette = useCallback((kk: number): Swatch[] => {
    const cen = centroidsRef.current;
    const counts = countsRef.current;
    const { n } = dimRef.current;
    if (!cen) return [];
    return Array.from({ length: kk }, (_, c) => ({
      hex: `#${toHex(cen[c * 3])}${toHex(cen[c * 3 + 1])}${toHex(cen[c * 3 + 2])}`,
      share: counts && n ? counts[c] / n : 0,
    })).sort((a, b) => b.share - a.share);
  }, []);

  // One full iteration per tick (assign + move), then repaint, until convergence.
  const tick = useCallback(() => {
    const px = pixelsRef.current;
    const assign = assignRef.current;
    const cen = centroidsRef.current;
    const counts = countsRef.current;
    const { n } = dimRef.current;
    if (!px || !assign || !cen || !counts || !n) return;
    const kk = cen.length / 3;
    assignPixels(px, n, cen, kk, assign);
    const moved = updatePalette(px, n, cen, kk, assign, counts);
    iterRef.current += 1;
    paint();
    setIteration(iterRef.current);
    setPalette(readPalette(kk));
    if (moved < 0.4 || iterRef.current >= Q_MAX_ITERS) {
      setStatus("done");
    } else {
      timerRef.current = setTimeout(tick, Q_PACE);
    }
  }, [paint, readPalette]);

  const quantise = useCallback(() => {
    const px = pixelsRef.current;
    const { n } = dimRef.current;
    if (!px || !n) return;
    if (timerRef.current) clearTimeout(timerRef.current);
    centroidsRef.current = seedPalette(px, n, k); // k-means++ start
    countsRef.current = new Int32Array(k);
    iterRef.current = 0;
    setIteration(0);
    setStatus("running");
    timerRef.current = setTimeout(tick, 150);
  }, [k, tick]);

  const stop = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setStatus("done");
  }, []);

  const changeK = (kk: number) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setK(kk);
    setStatus("idle");
    setPalette([]);
    setIteration(0);
    const canvas = quantRef.current;
    const ctx = canvas?.getContext("2d");
    if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
  };

  const running = status === "running";
  const busy = status === "loading";

  return (
    <section className="rounded-xl p-6 flex flex-col gap-5" style={{ background: "#4a4a4a", border: "1px solid #5a5a5a" }}>
      <div className="flex flex-col gap-1">
        <span className="text-xs uppercase tracking-widest font-medium" style={{ color: "#e6c73a" }}>
          Same algorithm · real pixels
        </span>
        <h2 className="text-xl font-bold" style={{ color: "#ffde59" }}>
          Colour quantisation — the ladybug in k colours
        </h2>
        <p className="text-sm font-light leading-relaxed" style={{ color: "#aaa" }}>
          Every pixel is a point in 3-D <span style={{ color: "#ffde59" }}>(R, G, B)</span> space. K-Means finds k
          representative colours — the palette — then repaints each pixel as its nearest centroid. It&apos;s the exact
          assign→move loop from above, just on ~{(dimRef.current.n / 1000).toFixed(0)}k points in colour space.
        </p>
      </div>

      {/* Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-4 rounded-lg px-4 py-3" style={{ background: "#383838", border: "1px solid #5a5a5a" }}>
        <div className="flex items-center gap-3 flex-1">
          <span className="text-sm font-semibold whitespace-nowrap">Colours</span>
          <span className="text-base font-bold tabular-nums px-2 py-0.5 rounded-lg" style={{ background: "#525252", color: "#ffde59" }}>
            k = {k}
          </span>
          <input
            type="range" min={2} max={12} step={1} value={k}
            disabled={running || busy}
            onChange={(e) => changeK(parseInt(e.target.value))}
            className="flex-1"
            style={{ accentColor: "#ffde59", cursor: running || busy ? "not-allowed" : "pointer", opacity: running || busy ? 0.4 : 1 }}
          />
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs tabular-nums font-light whitespace-nowrap" style={{ color: "#999" }}>
            {busy ? "loading image…" : status === "idle" ? "ready" : `iteration ${iteration}${status === "done" ? " · done" : ""}`}
          </span>
          <button
            onClick={running ? stop : quantise}
            disabled={busy}
            className="px-5 py-2 rounded-lg text-sm font-semibold transition-all whitespace-nowrap"
            style={{
              background: busy ? "#525252" : running ? "#525252" : "#ffde59",
              color: busy ? "#777" : running ? "#ffde59" : "#1a1a1a",
              border: running ? "1px solid #666" : "none",
              cursor: busy ? "not-allowed" : "pointer",
            }}
          >
            {busy ? "Loading…" : running ? "❚❚ Stop" : status === "done" ? "↺ Re-run" : "Quantise ▸"}
          </button>
        </div>
      </div>

      {/* Before / after */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="flex flex-col gap-2">
          <span className="text-xs font-medium uppercase tracking-wider" style={{ color: "#888" }}>Original</span>
          <canvas ref={originalRef} className="w-full rounded-lg" style={{ border: "1px solid #5a5a5a", imageRendering: "auto" }} />
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-xs font-medium uppercase tracking-wider" style={{ color: "#888" }}>
            K-Means · {k} colours
          </span>
          <div className="relative">
            <canvas ref={quantRef} className="w-full rounded-lg block" style={{ border: "1px solid #5a5a5a", background: "#383838", minHeight: 120 }} />
            {(status === "idle" || busy) && (
              <div className="absolute inset-0 flex items-center justify-center rounded-lg" style={{ background: "rgba(40,40,40,0.55)" }}>
                <span className="text-sm font-light px-3 py-1.5 rounded-lg" style={{ background: "#2a2a2a", color: "#ffde59", border: "1px solid #e6c73a" }}>
                  {busy ? "Loading…" : "Press Quantise ▸"}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Palette */}
      {palette.length > 0 && (
        <div className="flex flex-col gap-2">
          <span className="text-xs font-medium uppercase tracking-wider" style={{ color: "#888" }}>
            The palette — k centroids in colour space (bar width = share of pixels)
          </span>
          <div className="flex w-full h-9 rounded-lg overflow-hidden" style={{ border: "1px solid #5a5a5a" }}>
            {palette.map((s, i) => (
              <div key={i} title={`${s.hex} · ${(s.share * 100).toFixed(1)}%`} style={{ background: s.hex, flexGrow: Math.max(s.share, 0.001) }} />
            ))}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {palette.map((s, i) => (
              <span key={i} className="flex items-center gap-1.5 text-xs font-light" style={{ color: "#bbb" }}>
                <span className="w-3 h-3 rounded-sm inline-block" style={{ background: s.hex, border: "1px solid rgba(255,255,255,0.25)" }} />
                <span className="tabular-nums" style={{ color: "#ddd" }}>{s.hex}</span>
                <span className="tabular-nums" style={{ color: "#777" }}>{(s.share * 100).toFixed(0)}%</span>
              </span>
            ))}
          </div>
        </div>
      )}

      <p className="text-xs font-light leading-relaxed" style={{ color: "#777" }}>
        Watch the palette settle as the centroids drift to the mean of their colours — the ladybug&apos;s reds collapse
        into one or two swatches, the background greens into another. Drop k to 2–3 and the image posterises hard; raise
        it and detail returns. Same K-Means, 100k points, three dimensions.
      </p>
    </section>
  );
}
