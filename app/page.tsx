import Link from "next/link";

const topics = [
  {
    slug: "supervised-learning",
    title: "Supervised Learning",
    description: "Upload labelled data and fit a line — explore how a model learns from examples.",
    available: true,
  },
  {
    slug: "euclidean-distance",
    title: "Euclidean Distance",
    description: "Move two points and watch the Pythagorean theorem compute the distance between them.",
    available: true,
  },
  {
    slug: "knn",
    title: "K-Nearest Neighbours",
    description: "Drop a new point on the chart and watch its k closest neighbours vote on its class.",
    available: true,
  },
  {
    slug: "decision-trees",
    title: "Decision Trees",
    description: "Grow a flowchart of yes/no questions that sorts the data — then drop a new kid and trace its path to a verdict.",
    available: true,
  },
  {
    slug: "unsupervised-learning",
    title: "Unsupervised Learning",
    description: "Drop k centroids on unlabelled data and watch K-Means discover the clusters on its own.",
    available: true,
  },
  {
    slug: "gradient-descent",
    title: "Gradient Descent",
    description: "Roll a ball downhill to find a function's minimum — the engine that makes models learn.",
    available: true,
  },
  {
    slug: "logistic-regression",
    title: "Logistic Regression",
    description: "Fit an S-curve that turns a number into a probability, then let gradient descent tune it.",
    available: true,
  },
  {
    slug: "grid-world",
    title: "Reinforcement Learning",
    description: "Hit Train and watch a robot learn — by trial and error — to reach the treasure and avoid the pits.",
    available: true,
  },
  {
    slug: "word-embeddings",
    title: "Word Embeddings",
    description: "Words become points in space — find a word's nearest neighbours and watch king − man + woman land on queen.",
    available: true,
  },
  {
    slug: "next-word",
    title: "Next-Word Prediction",
    description: "See how a model writes — score every possible next word, roll a weighted dice, and watch a sentence appear one word at a time.",
    available: true,
  },
];

export default function Home() {
  return (
    <main className="min-h-screen flex flex-col" style={{ background: "#404040", color: "#f5f5f5" }}>
      <style>{`
        .topic-card {
          background: #4a4a4a;
          border: 1px solid #5a5a5a;
          transition: background 0.15s, border-color 0.15s;
        }
        .topic-card:hover {
          background: #505050;
          border-color: #e6c73a;
        }
        .topic-card:hover .topic-arrow {
          opacity: 1;
        }
        .topic-arrow {
          opacity: 0;
          transition: opacity 0.15s;
        }
      `}</style>

      {/* Header */}
      <header className="px-8 py-6 border-b" style={{ borderColor: "#5a5a5a" }}>
        <div className="max-w-4xl mx-auto">
          <p className="text-xs uppercase tracking-widest mb-1 font-medium" style={{ color: "#e6c73a" }}>
            Interactive
          </p>
          <h1 className="text-3xl font-bold" style={{ color: "#ffde59" }}>
            ML Fundamentals
          </h1>
          <p className="mt-1 text-sm font-light" style={{ color: "#999" }}>
            Hands-on visualisations for core machine learning concepts
          </p>
        </div>
      </header>

      {/* Topic grid */}
      <div className="flex-1 max-w-4xl w-full mx-auto px-8 py-10">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {topics.map((topic) =>
            topic.available ? (
              <Link
                key={topic.slug}
                href={`/${topic.slug}`}
                className="topic-card rounded-xl p-5 flex flex-col gap-3"
              >
                <div className="flex items-center justify-between">
                  <span
                    className="text-xs font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full"
                    style={{ background: "#ffde59", color: "#1a1a1a" }}
                  >
                    Available
                  </span>
                  <svg
                    className="topic-arrow"
                    width="16"
                    height="16"
                    fill="none"
                    stroke="#ffde59"
                    strokeWidth="2"
                    viewBox="0 0 24 24"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3" />
                  </svg>
                </div>
                <h2 className="font-semibold text-base" style={{ color: "#ffde59" }}>
                  {topic.title}
                </h2>
                <p className="text-sm font-light leading-relaxed" style={{ color: "#aaa" }}>
                  {topic.description}
                </p>
              </Link>
            ) : (
              <div
                key={topic.slug}
                className="rounded-xl p-5 flex flex-col gap-3"
                style={{ background: "#424242", border: "1px solid #4a4a4a", opacity: 0.5 }}
              >
                <div>
                  <span
                    className="text-xs font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full"
                    style={{ background: "#525252", color: "#777" }}
                  >
                    Coming soon
                  </span>
                </div>
                <h2 className="font-semibold text-base" style={{ color: "#888" }}>
                  {topic.title}
                </h2>
                <p className="text-sm font-light leading-relaxed" style={{ color: "#666" }}>
                  {topic.description}
                </p>
              </div>
            )
          )}
        </div>
      </div>
    </main>
  );
}
