import { FormEvent, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import {
  ArrowDownToLine,
  ArrowUpRight,
  Check,
  CircleAlert,
  ClipboardCheck,
  FileCheck2,
  Gauge,
  LoaderCircle,
  Play,
  RefreshCw,
  SearchCheck,
  ShieldCheck,
  Sparkles,
  Wrench,
  X,
} from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import "./Evaluations.css";

const API = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

type ExecutionSummary = {
  _id: string;
  input: string;
  output?: string;
  status: string;
  createdAt: string;
  agentId: string | { _id: string; name?: string; model?: string };
};

type EvaluationScores = {
  relevance: number | null;
  grounding: number | null;
  completeness: number | null;
  toolCorrectness: number | null;
  policyAdherence: number | null;
};

type EvaluationRecord = {
  _id: string;
  executionId: string | (ExecutionSummary & { _id: string });
  agentId: string | { _id: string; name?: string; model?: string };
  evaluatorModel: string;
  scores: EvaluationScores;
  overallScore: number;
  issues: string[];
  feedback: string;
  status: "GENERATED" | "REVIEWED";
  reviewNote?: string;
  createdAt: string;
  reviewedAt?: string;
};

const SCORE_ROWS: {
  key: keyof EvaluationScores;
  label: string;
  description: string;
  icon: typeof SearchCheck;
}[] = [
  { key: "relevance", label: "Relevance", description: "Does it answer the request?", icon: SearchCheck },
  { key: "grounding", label: "Grounding", description: "Supported by reference material", icon: FileCheck2 },
  { key: "completeness", label: "Completeness", description: "Covers the important requirements", icon: ClipboardCheck },
  { key: "toolCorrectness", label: "Tool correctness", description: "Tool choice and result handling", icon: Wrench },
  { key: "policyAdherence", label: "Policy adherence", description: "Follows recorded governance decisions", icon: ShieldCheck },
];

function executionIdOf(value: EvaluationRecord["executionId"]) {
  return typeof value === "string" ? value : value?._id ?? "";
}

function executionOf(value: EvaluationRecord["executionId"]) {
  return typeof value === "string" ? null : value;
}

function agentNameOf(value: EvaluationRecord["agentId"]) {
  return typeof value === "string" ? "Agent" : value?.name ?? "Agent";
}

function displayDate(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

function scoreTone(score: number | null) {
  if (score === null) return "unrated";
  if (score >= 85) return "strong";
  if (score >= 65) return "watch";
  return "weak";
}

export default function Evaluations() {
  const { token, user, logout } = useAuth();
  const [executions, setExecutions] = useState<ExecutionSummary[]>([]);
  const [evaluations, setEvaluations] = useState<EvaluationRecord[]>([]);
  const [selectedExecutionId, setSelectedExecutionId] = useState("");
  const [selectedEvaluationId, setSelectedEvaluationId] = useState("");
  const [referenceContext, setReferenceContext] = useState("");
  const [reviewNote, setReviewNote] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [savingReview, setSavingReview] = useState(false);
  const [error, setError] = useState("");

  async function loadData() {
    if (!token) return;
    setLoading(true);
    setError("");
    try {
      const headers = { Authorization: `Bearer ${token}` };
      const [executionResponse, evaluationResponse] = await Promise.all([
        axios.get(`${API}/executions`, { headers }),
        axios.get(`${API}/evaluations`, { headers }),
      ]);
      const completed = (executionResponse.data.data ?? []).filter(
        (execution: ExecutionSummary) =>
          execution.status === "COMPLETED" && Boolean(execution.output?.trim())
      ) as ExecutionSummary[];
      const records = (evaluationResponse.data.data ?? []) as EvaluationRecord[];
      setExecutions(completed);
      setEvaluations(records);
      setSelectedExecutionId((current) =>
        current && completed.some((execution) => execution._id === current)
          ? current
          : completed[0]?._id ?? ""
      );
      setSelectedEvaluationId((current) =>
        current && records.some((evaluation) => evaluation._id === current)
          ? current
          : records[0]?._id ?? ""
      );
    } catch (loadError: any) {
      setError(loadError.response?.data?.message ?? "Could not load evaluation data.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, [token]);

  const selectedEvaluation = useMemo(
    () => evaluations.find((evaluation) => evaluation._id === selectedEvaluationId) ?? null,
    [evaluations, selectedEvaluationId]
  );
  const selectedExecution = executions.find(
    (execution) => execution._id === selectedExecutionId
  );
  const filteredEvaluations = evaluations.filter((evaluation) => {
    const execution = executionOf(evaluation.executionId);
    const agentName = agentNameOf(evaluation.agentId);
    const query = search.trim().toLowerCase();
    return !query ||
      agentName.toLowerCase().includes(query) ||
      execution?.input.toLowerCase().includes(query) ||
      evaluation.status.toLowerCase().includes(query);
  });

  async function runEvaluation(event: FormEvent) {
    event.preventDefault();
    if (!token || !selectedExecutionId) return;
    setRunning(true);
    setError("");
    try {
      const response = await axios.post(
        `${API}/evaluations`,
        {
          executionId: selectedExecutionId,
          referenceContext: referenceContext.trim() || undefined,
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const evaluation = response.data.data as EvaluationRecord;
      setEvaluations((current) => [evaluation, ...current]);
      setSelectedEvaluationId(evaluation._id);
      setReviewNote("");
    } catch (evaluationError: any) {
      setError(
        evaluationError.response?.data?.message ??
          "Evaluation could not be completed. Check the local evaluator and try again."
      );
    } finally {
      setRunning(false);
    }
  }

  async function markReviewed() {
    if (!token || !selectedEvaluation || selectedEvaluation.status === "REVIEWED") return;
    setSavingReview(true);
    setError("");
    try {
      const response = await axios.patch(
        `${API}/evaluations/${selectedEvaluation._id}/review`,
        { reviewNote },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const updated = response.data.data as EvaluationRecord;
      setEvaluations((current) =>
        current.map((evaluation) =>
          evaluation._id === updated._id ? updated : evaluation
        )
      );
      setReviewNote(updated.reviewNote ?? "");
    } catch (reviewError: any) {
      setError(reviewError.response?.data?.message ?? "Could not update review status.");
    } finally {
      setSavingReview(false);
    }
  }

  const overallStyle = selectedEvaluation
    ? { "--score-angle": `${selectedEvaluation.overallScore * 3.6}deg` } as React.CSSProperties
    : undefined;

  return (
    <div className="app evaluations-app">
      <aside className="sidebar">
        <div className="brand">⚡ AgentForge</div>
        <nav>
          <Link to="/">Dashboard</Link>
          <Link to="/agents">Agents</Link>
          <Link to="/tools">Tools</Link>
          <Link to="/workflows">Workflows</Link>
          <Link to="/knowledge">Knowledge</Link>
          <Link to="/executions">Executions</Link>
          <Link to="/approvals">Approvals</Link>
          <Link to="/audit-logs">Audit Logs</Link>
          <Link to="/evaluations" className="active">Evaluations</Link>
          <Link to="/settings">Settings</Link>
        </nav>
        <div className="sidebar-user">
          <strong>{user?.name}</strong>
          <span>{user?.email}</span>
          <span>{user?.role}</span>
          <button type="button" onClick={logout}>Logout</button>
        </div>
      </aside>

      <main className="main evaluations-main">
        <header className="evaluation-header">
          <div>
            <p className="eyebrow">QUALITY / REVIEW WORKSPACE</p>
            <h1>Agent Evaluations</h1>
            <p className="muted">Score completed responses against their request, evidence and governance trail.</p>
          </div>
          <button className="evaluation-refresh" type="button" onClick={loadData} disabled={loading || running} aria-label="Refresh evaluations" title="Refresh">
            <RefreshCw size={17} className={loading ? "is-spinning" : ""} />
          </button>
        </header>

        {error && <div className="evaluation-alert"><CircleAlert size={16} />{error}</div>}

        <section className="evaluation-workspace">
          <aside className="evaluation-rail">
            <form className="evaluation-launcher" onSubmit={runEvaluation}>
              <div className="evaluation-section-head">
                <span className="evaluation-step">01</span>
                <div><p className="eyebrow">NEW REVIEW</p><h2>Choose a run</h2></div>
              </div>
              <label className="evaluation-field">
                <span>Completed execution</span>
                <select value={selectedExecutionId} onChange={(event) => setSelectedExecutionId(event.target.value)} disabled={loading || running || !executions.length}>
                  {executions.length === 0 && <option value="">No completed runs available</option>}
                  {executions.map((execution) => {
                    const agent = typeof execution.agentId === "string" ? "Agent" : execution.agentId.name ?? "Agent";
                    return <option value={execution._id} key={execution._id}>{agent} · {new Date(execution.createdAt).toLocaleString()}</option>;
                  })}
                </select>
              </label>
              {selectedExecution && <div className="evaluation-excerpt"><span>REQUEST</span><p>{selectedExecution.input}</p></div>}
              <label className="evaluation-field">
                <span>Reference context <small>optional</small></span>
                <textarea
                  value={referenceContext}
                  onChange={(event) => setReferenceContext(event.target.value)}
                  placeholder="Add an expected answer or source material to score grounding."
                  rows={5}
                  maxLength={8000}
                  disabled={running}
                />
              </label>
              <p className="evaluation-hint">Without reference context, grounding is marked unavailable rather than guessed.</p>
              <button className="evaluation-run-button" type="submit" disabled={running || loading || !selectedExecutionId}>
                {running ? <LoaderCircle size={16} className="is-spinning" /> : <Sparkles size={16} />}
                {running ? "Evaluating response..." : "Run evaluation"}
              </button>
            </form>

            <div className="evaluation-history">
              <div className="evaluation-history-heading">
                <div><p className="eyebrow">SAVED RESULTS</p><h2>Review history</h2></div>
                <span>{evaluations.length}</span>
              </div>
              <label className="evaluation-search">
                <SearchCheck size={15} />
                <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Filter reviews" />
              </label>
              <div className="evaluation-history-list">
                {filteredEvaluations.map((evaluation) => {
                  const execution = executionOf(evaluation.executionId);
                  const active = evaluation._id === selectedEvaluationId;
                  return (
                    <button
                      type="button"
                      className={`evaluation-history-item${active ? " selected" : ""}`}
                      key={evaluation._id}
                      onClick={() => {
                        setSelectedEvaluationId(evaluation._id);
                        setReviewNote(evaluation.reviewNote ?? "");
                      }}
                    >
                      <span className={`history-score ${scoreTone(evaluation.overallScore)}`}>{evaluation.overallScore}</span>
                      <span className="history-copy"><strong>{agentNameOf(evaluation.agentId)}</strong><small>{execution?.input || "Execution response"}</small><small>{displayDate(evaluation.createdAt)}</small></span>
                      <span className={`review-state ${evaluation.status.toLowerCase()}`}>{evaluation.status === "REVIEWED" ? <Check size={12} /> : <span className="review-dot" />}{evaluation.status}</span>
                    </button>
                  );
                })}
                {!filteredEvaluations.length && <div className="evaluation-history-empty">{loading ? "Loading history..." : "No saved evaluations yet."}</div>}
              </div>
            </div>
          </aside>

          <section className="evaluation-result">
            {selectedEvaluation ? (
              <>
                <div className="evaluation-result-header">
                  <div>
                    <p className="eyebrow">EVALUATION REPORT / {selectedEvaluation._id.slice(-8).toUpperCase()}</p>
                    <h2>{agentNameOf(selectedEvaluation.agentId)}</h2>
                    <p>{executionOf(selectedEvaluation.executionId)?.input ?? "Execution detail unavailable"}</p>
                  </div>
                  <span className={`evaluation-status-pill ${selectedEvaluation.status.toLowerCase()}`}>
                    {selectedEvaluation.status === "REVIEWED" ? <Check size={13} /> : <span className="review-dot" />}
                    {selectedEvaluation.status === "REVIEWED" ? "Reviewed" : "Needs review"}
                  </span>
                </div>

                <div className="evaluation-score-layout">
                  <div className="overall-score-wrap">
                    <div className={`overall-score-ring ${scoreTone(selectedEvaluation.overallScore)}`} style={overallStyle}>
                      <div><strong>{selectedEvaluation.overallScore}</strong><span>OVERALL</span></div>
                    </div>
                    <p>Composite quality score</p>
                  </div>
                  <div className="evaluation-score-grid">
                    {SCORE_ROWS.map(({ key, label, description, icon: Icon }) => {
                      const score = selectedEvaluation.scores[key];
                      return (
                        <article className={`criterion-score ${scoreTone(score)}`} key={key}>
                          <div className="criterion-top"><span><Icon size={15} />{label}</span><strong>{score === null ? "N/A" : `${score}%`}</strong></div>
                          <div className="criterion-meter"><span style={{ width: `${score ?? 0}%` }} /></div>
                          <p>{description}</p>
                        </article>
                      );
                    })}
                  </div>
                </div>

                <div className="evaluation-detail-grid">
                  <article className="evaluation-detail-block">
                    <div className="evaluation-detail-title"><CircleAlert size={16} /><h3>Issues found</h3><span>{selectedEvaluation.issues.length}</span></div>
                    {selectedEvaluation.issues.length ? (
                      <ul className="evaluation-issues">{selectedEvaluation.issues.map((issue, index) => <li key={`${index}-${issue}`}>{issue}</li>)}</ul>
                    ) : <p className="evaluation-no-issues"><Check size={15} />No specific issues were identified.</p>}
                  </article>
                  <article className="evaluation-detail-block feedback-block">
                    <div className="evaluation-detail-title"><Gauge size={16} /><h3>Evaluator feedback</h3></div>
                    <p>{selectedEvaluation.feedback}</p>
                    <small>Scored by {selectedEvaluation.evaluatorModel} · {displayDate(selectedEvaluation.createdAt)}</small>
                  </article>
                </div>

                {executionOf(selectedEvaluation.executionId) && (
                  <details className="evaluation-response-details">
                    <summary><ArrowDownToLine size={15} /> Inspect evaluated response</summary>
                    <div><strong>Agent response</strong><p>{executionOf(selectedEvaluation.executionId)?.output}</p></div>
                  </details>
                )}

                <div className="evaluation-review-bar">
                  <label>
                    <span>Reviewer note</span>
                    <input
                      value={reviewNote}
                      onChange={(event) => setReviewNote(event.target.value)}
                      placeholder="Add a note before marking reviewed"
                      maxLength={2000}
                      disabled={selectedEvaluation.status === "REVIEWED" || savingReview}
                    />
                  </label>
                  {selectedEvaluation.status === "REVIEWED" ? (
                    <span className="evaluation-reviewed-by"><Check size={15} /> Reviewed {selectedEvaluation.reviewedAt ? displayDate(selectedEvaluation.reviewedAt) : ""}</span>
                  ) : (
                    <button type="button" onClick={markReviewed} disabled={savingReview}>
                      {savingReview ? <LoaderCircle size={15} className="is-spinning" /> : <Check size={15} />}
                      Mark reviewed
                    </button>
                  )}
                </div>
              </>
            ) : (
              <div className="evaluation-welcome">
                <div className="evaluation-welcome-icon"><Sparkles size={21} /></div>
                <p className="eyebrow">QUALITY INTELLIGENCE</p>
                <h2>Review the response, not just the run.</h2>
                <p>Select a completed execution to evaluate, or open a saved report from the history.</p>
                {executions.length === 0 && !loading && <Link to="/executions">Browse executions <ArrowUpRight size={14} /></Link>}
                {loading && <span><LoaderCircle size={16} className="is-spinning" /> Loading execution history</span>}
                {!loading && evaluations.length > 0 && <span><X size={14} />Choose a report from the left to inspect its scores.</span>}
              </div>
            )}
          </section>
        </section>
      </main>
    </div>
  );
}
