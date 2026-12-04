import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import axios from "axios";
import {
  AlertTriangle,
  CheckCircle2,
  Clock3,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
  ShieldX,
  UserCheck,
  XCircle,
} from "lucide-react";

import { useAuth } from "../auth/AuthContext";
import "./ApprovalQueue.css";

const API = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

type PopulatedExecution = {
  _id: string;
  input?: string;
  output?: string;
  status: string;
  error?: string;
  createdAt?: string;
  startedAt?: string;
  completedAt?: string;
};

type PopulatedAgent = {
  _id: string;
  name?: string;
  model?: string;
  status?: string;
  riskLevel?: string;
};

type PopulatedTool = {
  _id: string;
  name?: string;
  description?: string;
  type?: string;
  endpoint?: string;
  method?: string;
  status?: string;
  requiresApproval?: boolean;
  riskLevel?: string;
};

type PopulatedUser = {
  _id: string;
  name?: string;
  email?: string;
  role?: string;
};

type ApprovalRequest = {
  _id: string;
  executionId: string | PopulatedExecution;
  agentId: string | PopulatedAgent;
  toolId: string | PopulatedTool;
  requestedBy: string | PopulatedUser;
  reviewedBy?: string | PopulatedUser;

  status:
    | "PENDING"
    | "APPROVED"
    | "REJECTED"
    | "CANCELLED";

  riskLevel:
    | "LOW"
    | "MEDIUM"
    | "HIGH"
    | "CRITICAL";

  toolName: string;
  agentName: string;
  inputSummary: string;
  decisionReason: string;
  reviewComment?: string;

  createdAt: string;
  updatedAt: string;
  reviewedAt?: string;
  workflowRunId?: string | null;
};

type RiskFilter =
  | "ALL"
  | ApprovalRequest["riskLevel"];

type ActionType =
  | "APPROVE"
  | "REJECT"
  | null;

function asId(
  value:
    | string
    | { _id: string }
    | undefined
) {
  if (!value) return "";

  return typeof value === "string"
    ? value
    : value._id;
}

function getExecution(
  value: ApprovalRequest["executionId"]
) {
  return typeof value === "string"
    ? null
    : value;
}

function getAgent(
  value: ApprovalRequest["agentId"]
) {
  return typeof value === "string"
    ? null
    : value;
}

function getTool(
  value: ApprovalRequest["toolId"]
) {
  return typeof value === "string"
    ? null
    : value;
}

function getRequestedBy(
  value: ApprovalRequest["requestedBy"]
) {
  return typeof value === "string"
    ? null
    : value;
}

function formatDate(value?: string) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return new Intl.DateTimeFormat(
    "en-IN",
    {
      dateStyle: "medium",
      timeStyle: "short",
    }
  ).format(date);
}

function riskClass(risk: string) {
  return `approval-risk approval-risk-${risk.toLowerCase()}`;
}

export default function ApprovalQueue() {
  const {
    token,
    user,
    logout,
  } = useAuth();

  const navigate = useNavigate();

  const [
    approvals,
    setApprovals,
  ] = useState<ApprovalRequest[]>([]);

  const [
    selectedId,
    setSelectedId,
  ] = useState<string | null>(null);

  const [
    riskFilter,
    setRiskFilter,
  ] = useState<RiskFilter>("ALL");

  const [
    comment,
    setComment,
  ] = useState("");

  const [
    loading,
    setLoading,
  ] = useState(true);

  const [
    refreshing,
    setRefreshing,
  ] = useState(false);

  const [
    action,
    setAction,
  ] = useState<ActionType>(null);

  const [
    error,
    setError,
  ] = useState("");

  const [
    success,
    setSuccess,
  ] = useState("");

  const isApprover =
    user?.role === "OWNER" ||
    user?.role === "ADMIN";

  const loadApprovals = useCallback(
    async (showLoader = false) => {
      if (!token) return;

      try {
        if (showLoader) {
          setLoading(true);
        }

        setRefreshing(true);
        setError("");

        const response =
          await axios.get(
            `${API}/approvals/pending`,
            {
              headers: {
                Authorization: `Bearer ${token}`,
              },
            }
          );

        const data =
          (response.data.data ??
            []) as ApprovalRequest[];

        setApprovals(data);

        setSelectedId((current) => {
          if (
            current &&
            data.some(
              (item) =>
                item._id === current
            )
          ) {
            return current;
          }

          return data[0]?._id ?? null;
        });
      } catch (err: any) {
        console.error(
          "Failed to load approvals:",
          err
        );

        setError(
          err.response?.data?.message ||
            "Failed to load the approval queue."
        );
      } finally {
        if (showLoader) {
          setLoading(false);
        }

        setRefreshing(false);
      }
    },
    [token]
  );

  useEffect(() => {
    if (token) {
      loadApprovals(true);
    }
  }, [token, loadApprovals]);

  useEffect(() => {
    if (
      !token ||
      !isApprover
    ) {
      return;
    }

    const timer =
      window.setInterval(() => {
        loadApprovals(false);
      }, 5000);

    return () => {
      window.clearInterval(timer);
    };
  }, [
    token,
    isApprover,
    loadApprovals,
  ]);

  const filteredApprovals =
    useMemo(() => {
      if (
        riskFilter === "ALL"
      ) {
        return approvals;
      }

      return approvals.filter(
        (approval) =>
          approval.riskLevel ===
          riskFilter
      );
    }, [
      approvals,
      riskFilter,
    ]);

  const selectedApproval =
    useMemo(
      () =>
        approvals.find(
          (approval) =>
            approval._id ===
            selectedId
        ) ?? null,
      [approvals, selectedId]
    );

  const selectedExecution =
    selectedApproval
      ? getExecution(
          selectedApproval.executionId
        )
      : null;

  const selectedAgent =
    selectedApproval
      ? getAgent(
          selectedApproval.agentId
        )
      : null;

  const selectedTool =
    selectedApproval
      ? getTool(
          selectedApproval.toolId
        )
      : null;

  const selectedRequester =
    selectedApproval
      ? getRequestedBy(
          selectedApproval.requestedBy
        )
      : null;

  async function processApproval(
    nextAction:
      | "APPROVE"
      | "REJECT"
  ) {
    if (
      !token ||
      !selectedApproval
    ) {
      return;
    }

    setAction(nextAction);
    setError("");
    setSuccess("");

    try {
      const endpoint =
        nextAction ===
        "APPROVE"
          ? `${API}/approvals/${selectedApproval._id}/approve`
          : `${API}/approvals/${selectedApproval._id}/reject`;

      const response =
        await axios.post(
          endpoint,
          {
            comment:
              comment.trim(),
          },
          {
            headers: {
              Authorization:
                `Bearer ${token}`,
            },
          }
        );

      setSuccess(
        response.data.message ||
          (nextAction ===
          "APPROVE"
            ? "Approval granted."
            : "Approval rejected.")
      );

      setComment("");

      const executionId = asId(
        selectedApproval.executionId
      );

      const workflowRunId =
        response.data?.data?.workflowRunId ||
        null;

      await loadApprovals(false);

      if (workflowRunId) {
        // Workflow approvals return to the workflow execution trace so the
        // user can see all steps and watch the workflow continue.
        navigate(`/workflows/runs/${workflowRunId}`);
      } else if (nextAction === "APPROVE") {
        // Preserve the existing standalone agent execution behavior.
        navigate(`/executions/${executionId}`);
      }
    } catch (err: any) {
      console.error(
        `Failed to ${nextAction.toLowerCase()} approval:`,
        err
      );

      setError(
        err.response?.data?.message ||
          `Failed to ${nextAction.toLowerCase()} this approval request.`
      );
    } finally {
      setAction(null);
    }
  }

  if (!isApprover) {
    return (
      <div className="auth-page">
        <div className="approval-access-denied">
          <div className="approval-access-icon">
            <ShieldX size={28} />
          </div>

          <p className="eyebrow">
            GOVERNANCE CONTROL
          </p>

          <h1>
            Approval access restricted
          </h1>

          <p className="muted">
            Human approval actions are
            available only to OWNER and
            ADMIN users.
          </p>

          <Link
            to="/"
            className="secondary-button"
          >
            Back to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="app approval-app">
      <aside className="sidebar">
        <div className="brand">
          ⚡ AgentForge
        </div>

        <nav>
          <Link to="/">
            Dashboard
          </Link>

          <Link to="/agents">
            Agents
          </Link>

          <Link to="/tools">
            Tools
          </Link>

          <Link to="/workflows">
  Workflows
</Link>

          <Link to="/knowledge">Knowledge</Link>

          <Link to="/executions">
            Executions
          </Link>

          <Link
            className="active"
            to="/approvals"
          >
            Approvals
          </Link>

          <Link to="/audit-logs">
  Audit Logs
</Link>

          <Link to="/evaluations">
            Evaluations
          </Link>

          <Link to="/settings">
            Settings
          </Link>
        </nav>

        <div className="sidebar-user">
          <strong>
            {user?.name}
          </strong>

          <span>
            {user?.email}
          </span>

          <span>
            {user?.role}
          </span>

          <button
            onClick={logout}
          >
            Logout
          </button>
        </div>
      </aside>

      <main className="main approval-main">
        <header className="approval-header">
          <div>
            <p className="eyebrow">
              GOVERNANCE &amp; CONTROL
            </p>

            <h1>
              Human Approval Queue
            </h1>

            <p className="muted">
              Review high-risk agent
              actions before they can
              execute.
            </p>
          </div>

          <button
            className="approval-refresh-button"
            onClick={() =>
              loadApprovals(false)
            }
            disabled={refreshing}
          >
            <RefreshCw
              size={16}
              className={
                refreshing
                  ? "approval-spin"
                  : ""
              }
            />

            {refreshing
              ? "Refreshing"
              : "Refresh"}
          </button>
        </header>

        <section className="approval-stats">
          <div className="approval-stat-card">
            <div className="approval-stat-icon">
              <Clock3 size={18} />
            </div>

            <div>
              <span>
                Pending
              </span>

              <strong>
                {approvals.length}
              </strong>
            </div>
          </div>

          <div className="approval-stat-card">
            <div className="approval-stat-icon approval-stat-high">
              <AlertTriangle size={18} />
            </div>

            <div>
              <span>
                High Risk
              </span>

              <strong>
                {
                  approvals.filter(
                    (approval) =>
                      approval.riskLevel ===
                      "HIGH"
                  ).length
                }
              </strong>
            </div>
          </div>

          <div className="approval-stat-card">
            <div className="approval-stat-icon approval-stat-critical">
              <ShieldX size={18} />
            </div>

            <div>
              <span>
                Critical
              </span>

              <strong>
                {
                  approvals.filter(
                    (approval) =>
                      approval.riskLevel ===
                      "CRITICAL"
                  ).length
                }
              </strong>
            </div>
          </div>

          <div className="approval-stat-card approval-stat-safe">
            <div className="approval-stat-icon">
              <ShieldCheck size={18} />
            </div>

            <div>
              <span>
                Governance
              </span>

              <strong className="approval-state-text">
                ACTIVE
              </strong>
            </div>
          </div>
        </section>

        {error && (
          <div className="approval-alert approval-alert-error">
            <XCircle size={16} />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div className="approval-alert approval-alert-success">
            <CheckCircle2 size={16} />
            <span>{success}</span>
          </div>
        )}

        <section className="approval-workspace">
          <div className="approval-list-panel">
            <div className="approval-list-head">
              <div>
                <h2>
                  Pending Requests
                </h2>

                <p className="muted">
                  Select an action to
                  inspect its risk context.
                </p>
              </div>

              <select
                className="approval-filter"
                value={riskFilter}
                onChange={(event) =>
                  setRiskFilter(
                    event.target
                      .value as RiskFilter
                  )
                }
              >
                <option value="ALL">
                  All risks
                </option>

                <option value="CRITICAL">
                  Critical
                </option>

                <option value="HIGH">
                  High
                </option>

                <option value="MEDIUM">
                  Medium
                </option>

                <option value="LOW">
                  Low
                </option>
              </select>
            </div>

            {loading ? (
              <div className="approval-empty-state">
                <RefreshCw
                  className="approval-spin"
                  size={24}
                />

                <h3>
                  Loading approval queue
                </h3>

                <p className="muted">
                  Fetching pending governance decisions...
                </p>
              </div>
            ) : filteredApprovals.length === 0 ? (
              <div className="approval-empty-state">
                <div className="approval-empty-icon">
                  <CheckCircle2 size={28} />
                </div>

                <h3>
                  {approvals.length === 0
                    ? "Queue is clear"
                    : "No matching requests"}
                </h3>

                <p className="muted">
                  {approvals.length === 0
                    ? "No agent action currently needs human approval."
                    : "Try a different risk filter."}
                </p>
              </div>
            ) : (
              <div className="approval-request-list">
                {filteredApprovals.map(
                  (approval) => {
                    const execution =
                      getExecution(
                        approval.executionId
                      );

                    const tool =
                      getTool(
                        approval.toolId
                      );

                    const requester =
                      getRequestedBy(
                        approval.requestedBy
                      );

                    const isSelected =
                      approval._id ===
                      selectedId;

                    return (
                      <button
                        key={
                          approval._id
                        }
                        type="button"
                        className={`approval-request-item ${
                          isSelected
                            ? "approval-request-item-selected"
                            : ""
                        }`}
                        onClick={() => {
                          setSelectedId(
                            approval._id
                          );

                          setComment(
                            ""
                          );

                          setError(
                            ""
                          );

                          setSuccess(
                            ""
                          );
                        }}
                      >
                        <div className="approval-request-item-top">
                          <span
                            className={riskClass(
                              approval.riskLevel
                            )}
                          >
                            {
                              approval.riskLevel
                            }
                          </span>

                          <span className="approval-request-time">
                            {formatDate(
                              approval.createdAt
                            )}
                          </span>
                        </div>

                        <strong>
                          {
                            approval.toolName
                          }
                        </strong>

                        <p>
                          {
                            approval.agentName
                          }

                          {tool?.type
                            ? ` · ${tool.type}`
                            : ""}
                        </p>

                        <div className="approval-request-item-bottom">
                          <span>
                            {requester?.name ||
                              requester?.email ||
                              "Unknown requester"}
                          </span>

                          <span>
                            {execution?.status ||
                              "WAITING_APPROVAL"}
                          </span>
                        </div>
                      </button>
                    );
                  }
                )}
              </div>
            )}
          </div>

          <div className="approval-detail-panel">
            {!selectedApproval ? (
              <div className="approval-detail-empty">
                <div className="approval-empty-icon">
                  <UserCheck size={28} />
                </div>

                <h2>
                  Select an approval request
                </h2>

                <p className="muted">
                  Choose a pending action
                  from the queue to inspect
                  and review it.
                </p>
              </div>
            ) : (
              <>
                <div className="approval-detail-header">
                  <div>
                    <div className="approval-detail-kicker">
                      <span
                        className={riskClass(
                          selectedApproval.riskLevel
                        )}
                      >
                        {
                          selectedApproval.riskLevel
                        }{" "}
                        RISK
                      </span>

                      <span className="approval-pending-badge">
                        <Clock3 size={13} />
                        Pending review
                      </span>
                    </div>

                    <h2>
                      {
                        selectedApproval.toolName
                      }
                    </h2>

                    <p className="muted">
                      Requested by{" "}
                      {selectedRequester?.name ||
                        "an agent user"}
                    </p>
                  </div>

                  <Link
                    to={`/executions/${asId(
                      selectedApproval.executionId
                    )}`}
                    className="approval-execution-link"
                  >
                    View execution
                    <ExternalLink size={14} />
                  </Link>
                </div>

                <div className="approval-governance-callout">
                  <ShieldCheck size={19} />

                  <div>
                    <strong>
                      Governance decision:
                      REQUIRE_APPROVAL
                    </strong>

                    <p>
                      {
                        selectedApproval.decisionReason
                      }
                    </p>
                  </div>
                </div>

                <div className="approval-detail-grid">
                  <div className="approval-detail-card">
                    <span>
                      Agent
                    </span>

                    <strong>
                      {selectedAgent?.name ||
                        selectedApproval.agentName}
                    </strong>

                    <small>
                      Model:{" "}
                      {selectedAgent?.model ||
                        "—"}
                    </small>
                  </div>

                  <div className="approval-detail-card">
                    <span>
                      Tool
                    </span>

                    <strong>
                      {selectedTool?.name ||
                        selectedApproval.toolName}
                    </strong>

                    <small>
                      {selectedTool?.method ||
                        "—"}{" "}
                      ·{" "}
                      {selectedTool?.type ||
                        "—"}
                    </small>
                  </div>

                  <div className="approval-detail-card">
                    <span>
                      Requester
                    </span>

                    <strong>
                      {selectedRequester?.name ||
                        "—"}
                    </strong>

                    <small>
                      {selectedRequester?.email ||
                        "—"}
                    </small>
                  </div>

                  <div className="approval-detail-card">
                    <span>
                      Requested
                    </span>

                    <strong>
                      {formatDate(
                        selectedApproval.createdAt
                      )}
                    </strong>

                    <small>
                      Execution:{" "}
                      {selectedExecution?._id ||
                        asId(
                          selectedApproval.executionId
                        )}
                    </small>
                  </div>
                </div>

                <div className="approval-detail-section">
                  <div className="approval-section-heading">
                    <div>
                      <h3>
                        Action summary
                      </h3>

                      <p className="muted">
                        The payload presented to
                        the governance layer.
                      </p>
                    </div>
                  </div>

                  <pre className="approval-input-box">
                    {
                      selectedApproval.inputSummary
                    }
                  </pre>
                </div>

                {selectedTool?.endpoint && (
                  <div className="approval-detail-section">
                    <div className="approval-section-heading">
                      <div>
                        <h3>
                          Tool target
                        </h3>

                        <p className="muted">
                          Endpoint configured
                          for this tool.
                        </p>
                      </div>
                    </div>

                    <div className="approval-endpoint-box">
                      <span>
                        {selectedTool.method ||
                          "GET"}
                      </span>

                      <code>
                        {
                          selectedTool.endpoint
                        }
                      </code>
                    </div>
                  </div>
                )}

                <div className="approval-detail-section">
                  <div className="approval-section-heading">
                    <div>
                      <h3>
                        Reviewer decision
                      </h3>

                      <p className="muted">
                        Add an optional reason.
                        This will be stored with
                        the approval audit trail.
                      </p>
                    </div>
                  </div>

                  <textarea
                    className="approval-comment"
                    value={comment}
                    onChange={(event) =>
                      setComment(
                        event.target.value
                      )
                    }
                    placeholder="Example: Approved for the customer support workflow test."
                    maxLength={2000}
                  />

                  <div className="approval-action-row">
                    <button
                      type="button"
                      className="approval-reject-button"
                      onClick={() =>
                        processApproval(
                          "REJECT"
                        )
                      }
                      disabled={Boolean(
                        action
                      )}
                    >
                      <XCircle size={16} />

                      {action === "REJECT"
                        ? "Rejecting..."
                        : "Reject action"}
                    </button>

                    <button
                      type="button"
                      className="approval-approve-button"
                      onClick={() =>
                        processApproval(
                          "APPROVE"
                        )
                      }
                      disabled={Boolean(
                        action
                      )}
                    >
                      <CheckCircle2 size={16} />

                      {action === "APPROVE"
                        ? "Approving..."
                        : "Approve & execute"}
                    </button>
                  </div>

                  <p className="approval-safety-note">
                    Approving will move the
                    execution back to the worker
                    queue. The tool will only run
                    after the worker validates the
                    approved request.
                  </p>
                </div>
              </>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}