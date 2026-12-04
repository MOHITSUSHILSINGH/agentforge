import { FormEvent, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import axios from "axios";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock3,
  ExternalLink,
  Loader2,
  MessageCircle,
  ShieldAlert,
  XCircle,
  Workflow as WorkflowIcon,
} from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import "./WorkflowRun.css";

const API = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

type StepRun = {
  stepIndex: number;
  name: string;
  agentId: string;
  toolId?: string;
  executionId?: string;
  status: string;
  input: string;
  output?: string;
  error?: string;
  startedAt?: string;
  completedAt?: string;
};

type WorkflowRunRecord = {
  _id: string;
  workflowId: string;
  workflowName: string;
  status: string;
  input: string;
  currentStepIndex: number;
  stepRuns: StepRun[];
  finalOutput?: string;
  error?: string;
  createdAt?: string;
  startedAt?: string;
  completedAt?: string;
};

function statusIcon(status: string) {
  if (status === "COMPLETED") return <CheckCircle2 size={17} />;
  if (status === "FAILED" || status === "BLOCKED") return <XCircle size={17} />;
  if (status === "WAITING_APPROVAL") return <ShieldAlert size={17} />;
  if (status === "RUNNING") return <Loader2 size={17} className="run-spin" />;
  return <Clock3 size={17} />;
}

function statusClass(status: string) {
  return `run-status run-${status.toLowerCase()}`;
}

export default function WorkflowRun() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { token, user, logout } = useAuth();

  const [run, setRun] = useState<WorkflowRunRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [conversationMode, setConversationMode] = useState<
    "NONE" | "FOLLOW_UP" | "ENDED"
  >("NONE");
  const [followUp, setFollowUp] = useState("");
  const [sendingFollowUp, setSendingFollowUp] = useState(false);
  const [followUpError, setFollowUpError] = useState("");

  const headers = useMemo(
    () => ({ Authorization: `Bearer ${token}` }),
    [token]
  );

  async function loadRun(showLoader = false) {
    if (!token || !id) return;

    if (showLoader) setLoading(true);

    try {
      const response = await axios.get(
        `${API}/workflows/runs/${id}`,
        { headers }
      );

      setRun(response.data?.data ?? null);
      setError("");
    } catch (err: any) {
      console.error("Failed to load workflow run:", err);
      setError(
        err.response?.data?.message ||
          "Failed to load workflow run."
      );
    } finally {
      if (showLoader) setLoading(false);
    }
  }

  useEffect(() => {
    loadRun(true);
  }, [id, token]);

  useEffect(() => {
    if (!run) return;

    const active = [
      "QUEUED",
      "RUNNING",
      "WAITING_APPROVAL",
    ].includes(run.status);

    if (!active) return;

    const timer = window.setInterval(
      () => loadRun(false),
      2000
    );

    return () => window.clearInterval(timer);
  }, [run?.status, id, token]);

  function openMoreExplanation() {
    setFollowUp("");
    setFollowUpError("");
    setConversationMode("FOLLOW_UP");
  }

  function endConversation() {
    setConversationMode("ENDED");
    setFollowUpError("");
    setFollowUp("");
  }

  async function submitFollowUp(event: FormEvent) {
    event.preventDefault();

    if (!token || !run || !followUp.trim()) return;

    try {
      setSendingFollowUp(true);
      setFollowUpError("");

      const response = await axios.post(
        `${API}/workflows/${run.workflowId}/run`,
        {
          input: [
            "PREVIOUS WORKFLOW SOLUTION:",
            run.finalOutput || "",
            "",
            "USER FOLLOW-UP REQUEST:",
            followUp.trim(),
          ].join("\n"),
        },
        { headers }
      );

      const nextRunId =
        response.data?.data?._id ||
        response.data?.data?.runId ||
        response.data?.runId;

      if (!nextRunId) {
        throw new Error(
          "The workflow started, but no new run ID was returned."
        );
      }

      navigate(`/workflows/runs/${nextRunId}`);
    } catch (err: any) {
      console.error("Failed to start workflow follow-up:", err);
      setFollowUpError(
        err.response?.data?.message ||
          err.message ||
          "Failed to start the follow-up workflow."
      );
    } finally {
      setSendingFollowUp(false);
    }
  }

  if (loading) {
    return (
      <div className="run-loading">
        Loading workflow run...
      </div>
    );
  }

  if (!run) {
    return (
      <div className="run-loading">
        <AlertCircle size={24} />
        <p>{error || "Workflow run not found."}</p>
        <button
          type="button"
          onClick={() => navigate("/workflows")}
        >
          Back to Workflows
        </button>
      </div>
    );
  }

  const completed = run.status === "COMPLETED";

  return (
    <div className="run-page">
      <aside className="run-sidebar">
        <div className="run-brand">⚡ AgentForge</div>

        <nav>
          <Link to="/">Dashboard</Link>
          <Link to="/agents">Agents</Link>
          <Link to="/tools">Tools</Link>
          <Link to="/workflows" className="active">
            Workflows
          </Link>
          <Link to="/knowledge">Knowledge</Link>
          <Link to="/executions">Executions</Link>
          <Link to="/approvals">Approvals</Link>
          <Link to="/audit-logs">Audit Logs</Link>
          <Link to="/evaluations">Evaluations</Link>
          <Link to="/settings">Settings</Link>
        </nav>

        <div className="run-user">
          <strong>{user?.name}</strong>
          <span>{user?.email}</span>
          <span>{user?.role}</span>
          <button type="button" onClick={logout}>
            Logout
          </button>
        </div>
      </aside>

      <main className="run-main">
        <div className="run-topbar">
          <Link to="/workflows" className="run-back">
            <ArrowLeft size={16} /> Back to Workflows
          </Link>

          {run.status === "WAITING_APPROVAL" && (
            <Link to="/approvals" className="run-approval-link">
              <ShieldAlert size={16} /> Review approval
            </Link>
          )}
        </div>

        <header className="run-header">
          <div>
            <div className="run-eyebrow">
              <WorkflowIcon size={14} /> WORKFLOW EXECUTION
            </div>

            <h1>{run.workflowName}</h1>
            <p>Run ID: {run._id}</p>
          </div>

          <div className={statusClass(run.status)}>
            {statusIcon(run.status)}
            <span>{run.status.replaceAll("_", " ")}</span>
          </div>
        </header>

        <section className="run-summary">
          <div>
            <span>Current step</span>
            <strong>
              {Math.min(
                run.currentStepIndex + 1,
                run.stepRuns.length
              )} / {run.stepRuns.length}
            </strong>
          </div>

          <div>
            <span>Started</span>
            <strong>
              {run.startedAt
                ? new Date(run.startedAt).toLocaleString()
                : "—"}
            </strong>
          </div>

          <div>
            <span>Completed</span>
            <strong>
              {run.completedAt
                ? new Date(run.completedAt).toLocaleString()
                : "In progress"}
            </strong>
          </div>
        </section>

        <section className="run-panel">
          <div className="run-panel-head">
            <div>
              <span className="run-kicker">WORKFLOW TRACE</span>
              <h2>Execution sequence</h2>
              <p>
                Each workflow step creates a normal AgentForge
                execution, so existing governance and approvals
                still apply.
              </p>
            </div>
          </div>

          <div className="run-steps">
            {run.stepRuns.map((step, index) => (
              <article
                className={`run-step ${
                  step.status === "RUNNING" ? "current" : ""
                }`}
                key={`${step.stepIndex}-${
                  step.executionId || "pending"
                }`}
              >
                <div className="run-step-rail">
                  <div
                    className={`run-step-number ${step.status.toLowerCase()}`}
                  >
                    {index + 1}
                  </div>

                  {index < run.stepRuns.length - 1 && (
                    <div className="run-step-line" />
                  )}
                </div>

                <div className="run-step-card">
                  <div className="run-step-head">
                    <div>
                      <span className="run-kicker">
                        STEP {index + 1}
                      </span>
                      <h3>{step.name}</h3>
                    </div>

                    <span className={statusClass(step.status)}>
                      {statusIcon(step.status)} {step.status.replaceAll("_", " ")}
                    </span>
                  </div>

                  <div className="run-step-meta">
                    <span>Agent ID: {step.agentId}</span>
                    {step.toolId && (
                      <span>Tool ID: {step.toolId}</span>
                    )}
                    {step.executionId && (
                      <Link
                        to={`/executions/${step.executionId}`}
                      >
                        <ExternalLink size={13} /> Open execution
                      </Link>
                    )}
                  </div>

                  {step.status === "WAITING_APPROVAL" && (
                    <div className="run-waiting">
                      <ShieldAlert size={18} />
                      <div>
                        <strong>Human approval required</strong>
                        <p>
                          This workflow is paused until the tool
                          action is approved.
                        </p>
                      </div>
                      <Link to="/approvals">
                        Open approval queue
                      </Link>
                    </div>
                  )}

                  {step.output && (
                    <div className="run-output">
                      <span>Step output</span>
                      <p>{step.output}</p>
                    </div>
                  )}

                  {step.error && (
                    <div className="run-error">
                      <XCircle size={16} />
                      <span>{step.error}</span>
                    </div>
                  )}
                </div>
              </article>
            ))}
          </div>
        </section>

        <section className="run-panel">
          <div className="run-panel-head compact">
            <div>
              <span className="run-kicker">ORIGINAL INPUT</span>
              <h2>Workflow request</h2>
            </div>
          </div>
          <div className="run-input">{run.input}</div>
        </section>

        {run.finalOutput && (
          <section className="run-panel final-panel">
            <div className="run-panel-head compact">
              <div>
                <span className="run-kicker">FINAL RESULT</span>
                <h2>Workflow output</h2>
              </div>
            </div>

            <div className="run-final-output">
              {run.finalOutput}
            </div>
          </section>
        )}

        {completed && (
          <section className="run-panel conversation-panel">
            <div className="run-conversation-head">
              <div className="run-conversation-icon">
                <MessageCircle size={18} />
              </div>

              <div>
                <span className="run-kicker">NEXT STEP</span>
                <h2>How would you like to continue?</h2>
                <p>
                  Review the solution above, ask for more explanation,
                  or finish the conversation.
                </p>
              </div>
            </div>

            {conversationMode === "NONE" && (
              <div className="run-conversation-actions">
                <button
                  type="button"
                  className="run-action satisfied"
                  onClick={endConversation}
                >
                  <CheckCircle2 size={17} />
                  <span>
                    <strong>I'm satisfied with the solution</strong>
                    <small>Finish this conversation</small>
                  </span>
                </button>

                <button
                  type="button"
                  className="run-action explanation"
                  onClick={openMoreExplanation}
                >
                  <MessageCircle size={17} />
                  <span>
                    <strong>I want more explanation</strong>
                    <small>Ask a follow-up question</small>
                  </span>
                </button>

                <button
                  type="button"
                  className="run-action end"
                  onClick={endConversation}
                >
                  <XCircle size={17} />
                  <span>
                    <strong>End conversation</strong>
                    <small>Close this workflow conversation</small>
                  </span>
                </button>
              </div>
            )}

            {conversationMode === "FOLLOW_UP" && (
              <form
                className="run-followup-form"
                onSubmit={submitFollowUp}
              >
                <label htmlFor="workflow-follow-up">
                  What would you like explained?
                </label>

                <textarea
                  id="workflow-follow-up"
                  value={followUp}
                  onChange={(event) =>
                    setFollowUp(event.target.value)
                  }
                  placeholder="For example: Explain the weather result in more detail and tell me what the wind conditions mean."
                  rows={4}
                  disabled={sendingFollowUp}
                />

                {followUpError && (
                  <div className="run-followup-error">
                    <AlertCircle size={15} />
                    <span>{followUpError}</span>
                  </div>
                )}

                <div className="run-followup-footer">
                  <button
                    type="button"
                    className="run-followup-cancel"
                    onClick={() => {
                      setConversationMode("NONE");
                      setFollowUp("");
                      setFollowUpError("");
                    }}
                    disabled={sendingFollowUp}
                  >
                    Back
                  </button>

                  <button
                    type="submit"
                    className="run-followup-submit"
                    disabled={
                      sendingFollowUp || !followUp.trim()
                    }
                  >
                    {sendingFollowUp
                      ? "Starting follow-up..."
                      : "Continue →"}
                  </button>
                </div>
              </form>
            )}

            {conversationMode === "ENDED" && (
              <div className="run-ended-state">
                <div className="run-ended-check">
                  <CheckCircle2 size={20} />
                </div>
                <div>
                  <strong>Conversation ended</strong>
                  <p>
                    This workflow run is complete. The full trace remains
                    available in workflow history.
                  </p>
                </div>
                <Link to="/workflows">Back to Workflows</Link>
              </div>
            )}
          </section>
        )}

        {run.error && run.status === "FAILED" && (
          <div className="run-failure-banner">
            <AlertCircle size={17} /> {run.error}
          </div>
        )}
      </main>
    </div>
  );
}
