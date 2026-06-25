"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

// ---------------------------------------------------------------------------
// A tiny toy "language model": a table from the last word to the words that
// could come next, each with a base probability. Real models predict subword
// *tokens* over a ~50,000-entry vocabulary; this uses whole words and a handful
// of options so the mechanism — score every option, then roll a weighted dice —
// is visible. Keys are lowercase; the chosen word's text is shown as-is.
// ---------------------------------------------------------------------------
interface Cand { word: string; p: number; }

const MODEL: Record<string, Cand[]> = {
  // — "The cat sat on the ___" —
  the: [
    { word: "mat", p: 0.45 }, { word: "sofa", p: 0.18 }, { word: "floor", p: 0.12 },
    { word: "roof", p: 0.10 }, { word: "windowsill", p: 0.08 }, { word: "keyboard", p: 0.07 },
  ],
  mat: [{ word: ".", p: 0.5 }, { word: "and", p: 0.3 }, { word: "by", p: 0.2 }],
  sofa: [{ word: ".", p: 0.5 }, { word: "and", p: 0.3 }, { word: "near", p: 0.2 }],
  floor: [{ word: ".", p: 0.6 }, { word: "and", p: 0.4 }],
  roof: [{ word: ".", p: 0.6 }, { word: "and", p: 0.4 }],
  windowsill: [{ word: ".", p: 0.6 }, { word: "and", p: 0.4 }],
  keyboard: [{ word: ".", p: 0.5 }, { word: "and", p: 0.5 }],
  and: [{ word: "the", p: 0.4 }, { word: "purred", p: 0.2 }, { word: "fell", p: 0.15 }, { word: "yawned", p: 0.15 }, { word: "stared", p: 0.1 }],
  by: [{ word: "the", p: 1 }],
  near: [{ word: "the", p: 1 }],
  purred: [{ word: ".", p: 0.6 }, { word: "softly", p: 0.4 }],
  fell: [{ word: "asleep", p: 0.6 }, { word: "off", p: 0.4 }],
  yawned: [{ word: ".", p: 0.7 }, { word: "loudly", p: 0.3 }],
  stared: [{ word: "at", p: 0.7 }, { word: "blankly", p: 0.3 }],
  asleep: [{ word: ".", p: 1 }],
  off: [{ word: "the", p: 1 }],
  softly: [{ word: ".", p: 1 }],
  loudly: [{ word: ".", p: 1 }],
  at: [{ word: "the", p: 0.6 }, { word: "me", p: 0.4 }],
  blankly: [{ word: ".", p: 1 }],
  me: [{ word: ".", p: 1 }],

  // — "Once upon a ___" —
  a: [{ word: "time", p: 0.5 }, { word: "dragon", p: 0.2 }, { word: "princess", p: 0.15 }, { word: "castle", p: 0.15 }],
  time: [{ word: "there", p: 0.4 }, { word: ".", p: 0.3 }, { word: "ago", p: 0.3 }],
  there: [{ word: "was", p: 1 }],
  was: [{ word: "a", p: 0.6 }, { word: "no", p: 0.2 }, { word: "once", p: 0.2 }],
  ago: [{ word: ".", p: 1 }],
  dragon: [{ word: "lived", p: 0.5 }, { word: ".", p: 0.5 }],
  princess: [{ word: "lived", p: 0.6 }, { word: ".", p: 0.4 }],
  castle: [{ word: ".", p: 0.6 }, { word: "stood", p: 0.4 }],
  lived: [{ word: "happily", p: 0.4 }, { word: "alone", p: 0.3 }, { word: "nearby", p: 0.3 }],
  stood: [{ word: "tall", p: 0.6 }, { word: "empty", p: 0.4 }],
  happily: [{ word: "ever", p: 0.7 }, { word: ".", p: 0.3 }],
  ever: [{ word: "after", p: 1 }],
  after: [{ word: ".", p: 1 }],
  alone: [{ word: ".", p: 1 }],
  nearby: [{ word: ".", p: 1 }],
  tall: [{ word: ".", p: 1 }],
  empty: [{ word: ".", p: 1 }],
  no: [{ word: "one", p: 1 }],
  one: [{ word: ".", p: 1 }],
  once: [{ word: "more", p: 1 }],
  more: [{ word: ".", p: 1 }],

  // — "I think therefore I ___" —
  i: [{ word: "am", p: 0.6 }, { word: "exist", p: 0.2 }, { word: "think", p: 0.1 }, { word: "dream", p: 0.1 }],
  am: [{ word: ".", p: 0.4 }, { word: "here", p: 0.3 }, { word: "alive", p: 0.3 }],
  exist: [{ word: ".", p: 1 }],
  think: [{ word: ".", p: 0.4 }, { word: "therefore", p: 0.3 }, { word: "so", p: 0.3 }],
  therefore: [{ word: "I", p: 1 }],
  so: [{ word: ".", p: 1 }],
  here: [{ word: ".", p: 1 }],
  alive: [{ word: ".", p: 1 }],
  dream: [{ word: ".", p: 1 }],
};

const PROMPTS = [
  { label: "The cat sat on the …", tokens: ["The", "cat", "sat", "on", "the"] },
  { label: "Once upon a …", tokens: ["Once", "upon", "a"] },
  { label: "I think therefore I …", tokens: ["I", "think", "therefore", "I"] },
];

const MAX_LEN = 24;

interface DistItem extends Cand { q: number; }

// Apply temperature, then softmax: q ∝ p^(1/T). Low T sharpens (greedy),
// high T flattens (creative). T≈0 collapses to "always the top word".
function softmaxDist(cands: Cand[], T: number): DistItem[] {
  if (!cands.length) return [];
  const ordered = [...cands].sort((a, b) => b.p - a.p);
  if (T < 0.05) return ordered.map((c, i) => ({ ...c, q: i === 0 ? 1 : 0 }));
  const ws = ordered.map((c) => Math.pow(c.p, 1 / T));
  const sum = ws.reduce((a, b) => a + b, 0);
  return ordered.map((c, i) => ({ ...c, q: ws[i] / sum }));
}

export default function NextWord() {
  const [promptIdx, setPromptIdx] = useState(0);
  const [tokens, setTokens] = useState<string[]>(PROMPTS[0].tokens);
  const [temperature, setTemperature] = useState(0.8);
  const [auto, setAuto] = useState(false);
  const [lastPick, setLastPick] = useState<{ word: string; r: number; wasTop: boolean } | null>(null);

  const current = (tokens[tokens.length - 1] ?? "").toLowerCase();
  const done = current === ".";
  const tooLong = tokens.length > MAX_LEN;
  const dist = softmaxDist(MODEL[current] ?? [], temperature);

  const sampleNext = () => {
    if (done || tooLong || !dist.length) return;
    const r = Math.random();
    let acc = 0;
    let idx = dist.length - 1;
    for (let i = 0; i < dist.length; i++) {
      acc += dist[i].q;
      if (r <= acc) { idx = i; break; }
    }
    const word = dist[idx].word;
    setLastPick({ word, r, wasTop: idx === 0 });
    setTokens((t) => [...t, word]);
    if (word === "." || tokens.length + 1 > MAX_LEN) setAuto(false);
  };

  // Auto-write: keep rolling until the sentence ends. Re-runs after each token
  // because `tokens` is a dependency, scheduling the next roll.
  useEffect(() => {
    if (!auto || done || tooLong) return;
    const id = setTimeout(sampleNext, 650);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, tokens, done, tooLong]);

  const reset = (idx = promptIdx) => {
    setPromptIdx(idx);
    setTokens(PROMPTS[idx].tokens);
    setLastPick(null);
    setAuto(false);
  };

  const sentence = tokens.join(" ").replace(/ \./g, ".");
  const tempLabel =
    temperature < 0.05 ? "greedy" : temperature < 0.7 ? "focused" : temperature < 1.3 ? "balanced" : "wild";
  const tempColor = temperature < 0.7 ? "#5b9cff" : temperature < 1.3 ? "#34d399" : "#ff6b6b";
  const label = (w: string) => (w === "." ? "▪ (end)" : w);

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
            <h1 className="text-2xl font-bold" style={{ color: "#ffde59" }}>Next-Word Prediction</h1>
            <p className="text-sm font-light" style={{ color: "#999" }}>
              How a model writes: score every possible next word, then <span style={{ color: "#ffde59" }}>roll a weighted dice</span> — one word at a time.
            </p>
          </div>
          <div className="text-xs px-3 py-1 rounded-full font-medium" style={{ background: "#525252", color: "#ffde59", border: "1px solid #e6c73a" }}>
            Language Model Demo
          </div>
        </div>
      </header>

      <div className="flex-1 max-w-6xl w-full mx-auto px-8 py-6 flex flex-col gap-6">
        <div className="flex flex-col lg:flex-row gap-6" style={{ minHeight: 460 }}>
          {/* Stage */}
          <div className="flex-1 rounded-xl p-5 flex flex-col gap-5" style={{ background: "#4a4a4a", border: "1px solid #5a5a5a" }}>
            {/* Running text */}
            <div className="rounded-lg px-5 py-4" style={{ background: "#383838", border: "1px solid #555", minHeight: 64 }}>
              <span className="text-lg leading-relaxed">{sentence}</span>
              {!done && !tooLong && <span className="text-lg" style={{ color: "#ffde59" }}> ▮</span>}
              {(done || tooLong) && <span className="text-sm font-light ml-2" style={{ color: "#34d399" }}>✓ complete</span>}
            </div>

            {!done && !tooLong ? (
              <>
                {/* Bars */}
                <div className="flex flex-col gap-2">
                  <span className="text-xs uppercase tracking-wider font-medium" style={{ color: "#888" }}>
                    P(next word) — given “…{tokens[tokens.length - 1]}”
                  </span>
                  {dist.map((it, i) => {
                    const chosen = lastPick?.word === it.word;
                    return (
                      <div key={it.word} className="flex items-center gap-3">
                        <span className="text-sm font-light text-right" style={{ width: 96, color: chosen ? "#34d399" : "#ddd" }}>
                          {label(it.word)}
                        </span>
                        <div className="flex-1 rounded-md overflow-hidden relative" style={{ height: 22, background: "#333" }}>
                          <div
                            style={{
                              width: `${it.q * 100}%`,
                              height: "100%",
                              background: chosen ? "#34d399" : "rgba(255,222,89,0.85)",
                              transition: "width 0.12s, background 0.15s",
                            }}
                          />
                          {i === 0 && (
                            <span className="absolute text-[10px] font-semibold px-1 rounded" style={{ right: 4, top: 3, color: "#1a1a1a", background: "rgba(255,255,255,0.55)" }}>
                              top pick
                            </span>
                          )}
                        </div>
                        <span className="text-sm tabular-nums font-light" style={{ width: 42, color: "#bbb" }}>
                          {(it.q * 100).toFixed(0)}%
                        </span>
                      </div>
                    );
                  })}
                </div>

                {/* Dice strip — inverse-CDF view of weighted sampling */}
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs uppercase tracking-wider font-medium" style={{ color: "#888" }}>
                    The dice roll
                  </span>
                  <div className="relative rounded-md overflow-hidden flex" style={{ height: 20, border: "1px solid #555" }}>
                    {dist.map((it, i) => (
                      <div
                        key={it.word}
                        title={`${label(it.word)} — ${(it.q * 100).toFixed(0)}%`}
                        style={{ width: `${it.q * 100}%`, height: "100%", background: i % 2 ? "rgba(255,222,89,0.45)" : "rgba(255,222,89,0.8)", transition: "width 0.12s" }}
                      />
                    ))}
                    {lastPick && (
                      <div className="absolute top-0 bottom-0 flex flex-col items-center" style={{ left: `${lastPick.r * 100}%`, transform: "translateX(-50%)", transition: "left 0.2s" }}>
                        <div style={{ width: 2, height: "100%", background: "#fff" }} />
                      </div>
                    )}
                  </div>
                  <div className="flex justify-between text-[10px] font-light" style={{ color: "#777" }}>
                    <span>0.0</span>
                    <span>a random number from 0 → 1 lands in a slice sized by probability</span>
                    <span>1.0</span>
                  </div>
                </div>

                {/* Feedback */}
                <div className="rounded-lg px-4 py-2.5 text-sm font-light" style={{ background: "#383838", border: "1px solid #4a4a4a", color: "#ccc", minHeight: 44 }}>
                  {lastPick ? (
                    <>
                      🎲 rolled <span style={{ color: "#34d399", fontWeight: 600 }}>{label(lastPick.word)}</span>
                      {lastPick.wasTop ? " — the top guess." : " — not the top guess! Sampling means the tallest bar doesn’t always win."}
                    </>
                  ) : (
                    <>Pick a word with “Roll the dice”, or hit “Auto-write” to watch a whole sentence appear.</>
                  )}
                </div>
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center gap-2 opacity-60" style={{ minHeight: 200 }}>
                <span className="text-sm font-light">
                  {tooLong ? "Reached the length limit." : "The model predicted an end-of-sentence."}
                </span>
                <span className="text-xs font-light" style={{ color: "#888" }}>Hit Reset to generate another.</span>
              </div>
            )}
          </div>

          {/* Controls */}
          <div className="rounded-xl flex flex-col overflow-hidden" style={{ background: "#383838", border: "1px solid #5a5a5a", width: "100%", maxWidth: 320 }}>
            {/* Prompt */}
            <div className="px-6 py-5 flex flex-col gap-2" style={{ borderBottom: "1px solid #4a4a4a" }}>
              <span className="text-sm font-semibold">Starting prompt</span>
              {PROMPTS.map((p, i) => (
                <button
                  key={p.label}
                  onClick={() => reset(i)}
                  className="text-left text-sm font-light px-3 py-2 rounded-lg transition-all"
                  style={{
                    background: promptIdx === i ? "#525252" : "transparent",
                    color: promptIdx === i ? "#ffde59" : "#bbb",
                    border: promptIdx === i ? "1px solid #e6c73a" : "1px solid #555",
                    cursor: "pointer",
                  }}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {/* Temperature */}
            <div className="px-6 py-5 flex flex-col gap-3" style={{ borderBottom: "1px solid #4a4a4a" }}>
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">Temperature</span>
                <span className="text-sm font-bold tabular-nums px-2.5 py-0.5 rounded-lg" style={{ background: "#525252", color: tempColor }}>
                  {temperature.toFixed(2)} · {tempLabel}
                </span>
              </div>
              <input
                type="range" min={0} max={2} step={0.05} value={temperature}
                onChange={(e) => setTemperature(parseFloat(e.target.value))}
                style={{ accentColor: "#ffde59", cursor: "pointer" }}
              />
              <p className="text-xs font-light leading-relaxed" style={{ color: "#777" }}>
                Drag it: <span style={{ color: "#5b9cff" }}>low</span> sharpens to one tall bar (predictable), <span style={{ color: "#ff6b6b" }}>high</span> flattens them (creative). At 0 it always takes the top pick.
              </p>
            </div>

            {/* Actions */}
            <div className="px-6 py-5 flex flex-col gap-2.5" style={{ borderBottom: "1px solid #4a4a4a" }}>
              <button
                onClick={sampleNext}
                disabled={done || tooLong || auto}
                className="py-2.5 rounded-lg text-sm font-semibold transition-all"
                style={{
                  background: done || tooLong || auto ? "#454545" : "#ffde59",
                  color: done || tooLong || auto ? "#777" : "#1a1a1a",
                  cursor: done || tooLong || auto ? "not-allowed" : "pointer",
                }}
              >
                🎲 Roll the dice
              </button>
              <button
                onClick={() => setAuto((a) => !a)}
                disabled={done || tooLong}
                className="py-2.5 rounded-lg text-sm font-medium transition-all"
                style={{
                  background: auto ? "#5c2020" : "#525252",
                  color: auto ? "#f5c5c5" : "#ddd",
                  border: `1px solid ${auto ? "#a83232" : "#666"}`,
                  cursor: done || tooLong ? "not-allowed" : "pointer",
                  opacity: done || tooLong ? 0.5 : 1,
                }}
              >
                {auto ? "■ Stop" : "▶ Auto-write"}
              </button>
              <button
                onClick={() => reset()}
                className="py-2 rounded-lg text-xs font-medium transition-all"
                style={{ background: "#525252", color: "#ccc", border: "1px solid #666", cursor: "pointer" }}
              >
                Reset
              </button>
            </div>

            {/* Caveat */}
            <div className="px-6 py-5">
              <p className="text-xs font-light leading-relaxed" style={{ color: "#777" }}>
                A real model scores <span style={{ color: "#aaa" }}>~50,000 subword tokens</span> at every step and feeds its own output back in to keep going. This toy uses whole words and a few options — but the loop is identical: <span style={{ color: "#aaa" }}>predict → sample → repeat</span>.
              </p>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
