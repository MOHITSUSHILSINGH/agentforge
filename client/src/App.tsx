import { useEffect, useState } from "react";
import axios from "axios";
import {
  Activity,
  ArrowUpRight,
  CheckCircle2,
  Clock3,
  Database,
  RefreshCw,
  ShieldCheck,
  Wrench,
  XCircle,
} from "lucide-react";

import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  Link,
  NavLink,
} from "react-router-dom";

import Login from "./pages/Login";
import Register from "./pages/Register";
import AgentBuilder from "./pages/AgentBuilder";
import AgentDetails from "./pages/AgentDetails";
import Executions from "./pages/Executions";
import ExecutionConversation from "./pages/ExecutionConversation";
import Tools from "./pages/Tools";
import ApprovalQueue from "./pages/ApprovalQueue";
import AuditLogs from "./pages/AuditLogs";
import Workflows from "./pages/workflows";
import WorkflowRun from "./pages/WorkflowRun";
import Knowledge from "./pages/Knowledge";
import Evaluations from "./pages/Evaluations";
import Monitoring from "./pages/Monitoring";
import CostUsage from "./pages/CostUsage";

import {
  AuthProvider,
  useAuth,
} from "./auth/AuthContext";

type Agent = {
  _id: string;
  name: string;
  description?: string;
  status: string;
  model: string;
  riskLevel: string;
};

type AnalyticsData = {
  rangeDays: number;
  summary: {
    total: number;
    completed: number;
    failed: number;
    blocked: number;
    waitingApproval: number;
    inProgress: number;
    averageDurationMs: number | null;
    successRate: number | null;
  };
  trend: { date: string; total: number; completed: number; failed: number }[];
  agents: {
    agentId: string;
    name: string;
    executions: number;
    completed: number;
    failed: number;
    successRate: number | null;
  }[];
  tools: { name: string; executions: number; failures: number }[];
  governance: {
    approvals: number;
    pendingApprovals: number;
    approved: number;
    rejected: number;
    ragSearches: number;
    chunksRetrieved: number;
  };
  modelUsage: {
    model: string;
    executions: number;
    reportedTokens: number;
    tokenReportedRuns: number;
  }[];
  recentExecutions: {
    _id: string;
    status: string;
    createdAt: string;
    durationMs: number | null;
    agentName: string;
  }[];
};

const API = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

/* =====================================================
   PROTECTED ROUTE
===================================================== */

function ProtectedRoute({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="auth-page">
        <p className="muted">Loading AgentForge...</p>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return children;
}

/* =====================================================
   SHARED SIDEBAR
===================================================== */

function Sidebar() {
  const { user, logout } = useAuth();

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    isActive ? "active" : "";

  return (
    <aside className="sidebar">
      <div className="brand">⚡ AgentForge</div>

      <nav>
        <NavLink to="/" end className={linkClass}>
          Dashboard
        </NavLink>

        <NavLink to="/agents" className={linkClass}>
          Agents
        </NavLink>

        <NavLink to="/tools" className={linkClass}>
          Tools
        </NavLink>

        <NavLink to="/workflows" className={linkClass}>
          Workflows
        </NavLink>

        <NavLink to="/knowledge" className={linkClass}>
          Knowledge
        </NavLink>

        <NavLink to="/executions" className={linkClass}>
          Executions
        </NavLink>

        <NavLink to="/approvals" className={linkClass}>
          Approvals
        </NavLink>

        <NavLink to="/audit-logs" className={linkClass}>
          Audit Logs
        </NavLink>

        <NavLink to="/evaluations" className={linkClass}>
          Evaluations
        </NavLink>

        <NavLink to="/monitoring" className={linkClass}>
          Monitoring
        </NavLink>

        <NavLink to="/cost-usage" className={linkClass}>
          Cost & Usage
        </NavLink>

        <NavLink to="/settings" className={linkClass}>
          Settings
        </NavLink>
      </nav>

      <div className="sidebar-user">
        <strong>{user?.name}</strong>
        <span>{user?.email}</span>
        <span>{user?.role}</span>

        <button onClick={logout}>Logout</button>
      </div>
    </aside>
  );
}

/* =====================================================
   DASHBOARD
===================================================== */

function Dashboard() {
  const { token } = useAuth();

  const [agents, setAgents] = useState<Agent[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [rangeDays, setRangeDays] = useState(30);
  const [loading, setLoading] = useState(true);
  const [analyticsError, setAnalyticsError] = useState("");

  async function loadDashboard() {
    setLoading(true);
    setAnalyticsError("");
    try {
      const headers = { Authorization: `Bearer ${token}` };
      const [agentResult, analyticsResult] = await Promise.allSettled([
        axios.get(`${API}/agents`, { headers }),
        axios.get(`${API}/analytics/overview?days=${rangeDays}`, { headers }),
      ]);

      if (agentResult.status === "fulfilled") {
        setAgents(agentResult.value.data.data ?? []);
      } else {
        console.error("Failed to load agents:", agentResult.reason);
      }

      if (analyticsResult.status === "fulfilled") {
        setAnalytics(analyticsResult.value.data.data ?? null);
      } else {
        console.error("Failed to load analytics:", analyticsResult.reason);
        setAnalyticsError("Analytics could not be loaded. Refresh to try again.");
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (token) {
      loadDashboard();
    }
  }, [token, rangeDays]);

  const summary = analytics?.summary;
  const maxTrend = Math.max(1, ...(analytics?.trend.map((day) => day.total) ?? []));
  const totalReportedTokens =
    analytics?.modelUsage.reduce((sum, item) => sum + item.reportedTokens, 0) ?? 0;

  function formatDuration(durationMs: number | null | undefined) {
    if (durationMs == null || !Number.isFinite(durationMs)) return "—";
    return durationMs < 1000
      ? `${Math.round(durationMs)} ms`
      : `${(durationMs / 1000).toFixed(1)} s`;
  }

  function formatTime(value: string) {
    return new Intl.DateTimeFormat(undefined, {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(value));
  }

  return (
    <div className="app">
      <Sidebar />

      <main className="main">
        <header className="dashboard-header">
          <div>
            <p className="eyebrow">OPERATIONS / EXECUTION INTELLIGENCE</p>

            <h1>AgentForge Analytics</h1>

            <p className="muted">
              Reliability, activity and governance across your agent runs.
            </p>
          </div>
          <div className="analytics-toolbar">
            <label className="analytics-range">
              <span>Period</span>
              <select
                value={rangeDays}
                onChange={(event) => setRangeDays(Number(event.target.value))}
              >
                <option value={7}>Last 7 days</option>
                <option value={30}>Last 30 days</option>
                <option value={90}>Last 90 days</option>
              </select>
            </label>
            <button
              className="analytics-refresh"
              type="button"
              title="Refresh analytics"
              aria-label="Refresh analytics"
              disabled={loading}
              onClick={loadDashboard}
            >
              <RefreshCw size={17} className={loading ? "is-spinning" : ""} />
            </button>
          </div>
        </header>

        {analyticsError && <div className="analytics-error">{analyticsError}</div>}

        <section className="analytics-kpis" aria-label="Execution summary">
          <article className="analytics-kpi">
            <span className="analytics-kpi-icon"><Activity size={17} /></span>
            <span className="analytics-kpi-label">Executions</span>
            <strong>{summary?.total ?? (loading ? "..." : "—")}</strong>
            <small>{summary?.inProgress ?? 0} in progress</small>
          </article>
          <article className="analytics-kpi">
            <span className="analytics-kpi-icon success"><CheckCircle2 size={17} /></span>
            <span className="analytics-kpi-label">Completed</span>
            <strong>{summary?.completed ?? (loading ? "..." : "—")}</strong>
            <small>{summary?.successRate == null ? "No completed results" : `${summary.successRate}% success rate`}</small>
          </article>
          <article className="analytics-kpi">
            <span className="analytics-kpi-icon danger"><XCircle size={17} /></span>
            <span className="analytics-kpi-label">Failed</span>
            <strong>{summary?.failed ?? (loading ? "..." : "—")}</strong>
            <small>{summary?.blocked ?? 0} blocked by policy</small>
          </article>
          <article className="analytics-kpi">
            <span className="analytics-kpi-icon"><Clock3 size={17} /></span>
            <span className="analytics-kpi-label">Average duration</span>
            <strong>{formatDuration(summary?.averageDurationMs)}</strong>
            <small>Completed runs with timing data</small>
          </article>
        </section>

        <section className="analytics-primary-grid">
          <article className="analytics-panel activity-panel">
            <div className="analytics-panel-heading">
              <div>
                <p className="eyebrow">EXECUTION ACTIVITY</p>
                <h2>Run volume</h2>
              </div>
              <span className="analytics-period-tag">{rangeDays} days</span>
            </div>
            {analytics?.trend.length ? (
              <div className="activity-chart" role="img" aria-label={`Execution activity over the last ${rangeDays} days`}>
                {analytics.trend.map((day) => (
                  <div className="activity-bar-column" key={day.date} title={`${day.date}: ${day.total} executions`}>
                    <span className="activity-bar-value">{day.total || ""}</span>
                    <div className="activity-bar-track">
                      <div
                        className="activity-bar"
                        style={{ height: `${Math.max(day.total ? 6 : 0, (day.total / maxTrend) * 100)}%` }}
                      >
                        <span className="activity-segment-completed" style={{ flexGrow: day.completed }} />
                        <span className="activity-segment-failed" style={{ flexGrow: day.failed }} />
                        <span className="activity-segment-other" style={{ flexGrow: Math.max(0, day.total - day.completed - day.failed) }} />
                      </div>
                    </div>
                    <span className="activity-bar-label">
                      {rangeDays <= 7 || day.date.endsWith("-01") || new Date(`${day.date}T00:00:00Z`).getUTCDay() === 1
                        ? new Date(`${day.date}T00:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" })
                        : ""}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="analytics-empty">{loading ? "Loading activity..." : "No executions in this period."}</div>
            )}
            <div className="chart-legend"><span><i className="legend-completed" /> Completed</span><span><i className="legend-failed" /> Failed / blocked</span><span><i className="legend-other" /> Other</span></div>
          </article>

          <article className="analytics-panel governance-panel">
            <div className="analytics-panel-heading">
              <div>
                <p className="eyebrow">GOVERNANCE & GROUNDING</p>
                <h2>Operational signals</h2>
              </div>
              <ShieldCheck size={19} />
            </div>
            <div className="signal-row">
              <span><ShieldCheck size={16} /> Approval requests</span>
              <strong>{analytics?.governance.approvals ?? (loading ? "..." : "—")}</strong>
            </div>
            <div className="signal-subrow">
              <span>{analytics?.governance.pendingApprovals ?? 0} pending</span>
              <span>{analytics?.governance.approved ?? 0} approved</span>
              <span>{analytics?.governance.rejected ?? 0} rejected</span>
            </div>
            <div className="signal-row">
              <span><Database size={16} /> RAG searches</span>
              <strong>{analytics?.governance.ragSearches ?? (loading ? "..." : "—")}</strong>
            </div>
            <div className="signal-subrow"><span>{analytics?.governance.chunksRetrieved ?? 0} knowledge chunks retrieved</span></div>
            <div className="signal-row">
              <span>Reported model tokens</span>
              <strong>{totalReportedTokens.toLocaleString()}</strong>
            </div>
            <div className="signal-subrow"><span>{analytics?.modelUsage.reduce((sum, item) => sum + item.tokenReportedRuns, 0) ?? 0} runs returned token counts</span></div>
            <p className="analytics-footnote">RAG and token telemetry is available for runs processed after tracking was added. Older activity is not backfilled.</p>
          </article>
        </section>

        <section className="analytics-secondary-grid">
          <article className="analytics-panel">
            <div className="analytics-panel-heading">
              <div><p className="eyebrow">AGENT PERFORMANCE</p><h2>Most active agents</h2></div>
              <Link to="/agents" className="analytics-text-link">All agents <ArrowUpRight size={14} /></Link>
            </div>
            <div className="analytics-table-wrap">
              <table className="analytics-table">
                <thead><tr><th>Agent</th><th>Executions</th><th>Completed</th><th>Success</th></tr></thead>
                <tbody>
                  {analytics?.agents.map((agent) => (
                    <tr key={agent.agentId}>
                      <td><Link to={`/agents/${agent.agentId}`}>{agent.name}</Link></td>
                      <td>{agent.executions}</td><td>{agent.completed}</td>
                      <td>{agent.successRate == null ? "—" : `${agent.successRate}%`}</td>
                    </tr>
                  ))}
                  {!analytics?.agents.length && <tr><td colSpan={4} className="analytics-empty-cell">{loading ? "Loading agents..." : `No agent runs in the last ${rangeDays} days.`}</td></tr>}
                </tbody>
              </table>
            </div>
          </article>

          <article className="analytics-panel">
            <div className="analytics-panel-heading">
              <div><p className="eyebrow">TOOL ACTIVITY</p><h2>Tools used</h2></div>
              <Wrench size={18} />
            </div>
            <div className="ranked-list">
              {analytics?.tools.map((tool, index) => (
                <div className="ranked-row" key={tool.name}>
                  <span className="rank-number">{String(index + 1).padStart(2, "0")}</span>
                  <span className="rank-name">{tool.name}<small>{tool.failures} failed</small></span>
                  <strong>{tool.executions}</strong>
                </div>
              ))}
              {!analytics?.tools.length && <div className="analytics-empty">{loading ? "Loading tool activity..." : "No tool executions in this period."}</div>}
            </div>
          </article>
        </section>

        <section className="analytics-secondary-grid analytics-bottom-grid">
          <article className="analytics-panel">
            <div className="analytics-panel-heading">
              <div><p className="eyebrow">MODEL MIX</p><h2>Reported usage</h2></div>
            </div>
            <div className="ranked-list">
              {analytics?.modelUsage.map((item) => (
                <div className="ranked-row" key={item.model}>
                  <span className="rank-name">{item.model}<small>{item.executions} completed runs</small></span>
                  <strong>{item.reportedTokens ? `${item.reportedTokens.toLocaleString()} tokens` : "—"}</strong>
                </div>
              ))}
              {!analytics?.modelUsage.length && <div className="analytics-empty">{loading ? "Loading model usage..." : "No model usage recorded in this period."}</div>}
            </div>
          </article>

          <article className="analytics-panel recent-panel">
            <div className="analytics-panel-heading">
              <div><p className="eyebrow">LATEST ACTIVITY</p><h2>Recent executions</h2></div>
              <Link to="/executions" className="analytics-text-link">View all <ArrowUpRight size={14} /></Link>
            </div>
            <div className="recent-execution-list">
              {analytics?.recentExecutions.map((item) => (
                <Link className="recent-execution-row" to={`/executions/${item._id}`} key={item._id}>
                  <span className={`execution-status-mark ${item.status.toLowerCase()}`} />
                  <span className="recent-execution-copy"><strong>{item.agentName}</strong><small>{formatTime(item.createdAt)}</small></span>
                  <span className="recent-execution-status">{item.status.replaceAll("_", " ")}</span>
                  <span className="recent-execution-duration">{formatDuration(item.durationMs)}</span>
                </Link>
              ))}
              {!analytics?.recentExecutions.length && <div className="analytics-empty">{loading ? "Loading recent executions..." : "No recent executions."}</div>}
            </div>
          </article>
        </section>

        <section className="dashboard-agent-footer">
          <span>{agents.length} agents in workspace</span>
          <Link to="/agents/new" className="analytics-text-link">Create agent <ArrowUpRight size={14} /></Link>
        </section>
      </main>
    </div>
  );
}

/* =====================================================
   AGENTS PAGE
===================================================== */

function AgentsPage() {
  const { token } = useAuth();
  const [agents, setAgents] = useState<Agent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function loadAgents() {
    try {
      setLoading(true);
      setError("");

      const response = await axios.get(`${API}/agents`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      setAgents(response.data.data ?? []);
    } catch (loadError: any) {
      console.error("Failed to load agents:", loadError);
      setError(loadError.response?.data?.message || "Failed to load agents.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (token) {
      loadAgents();
    }
  }, [token]);

  return (
    <div className="app">
      <Sidebar />

      <main className="main">
        <header>
          <div>
            <p className="eyebrow">AGENT MANAGEMENT</p>

            <h1>Agents</h1>

            <p className="muted">
              Create, inspect and manage your AI agents.
            </p>
          </div>

          <Link
            className="create-agent-button"
            to="/agents/new"
          >
            + Create Agent
          </Link>
        </header>

        {error && (
          <div
            style={{
              marginBottom: 20,
              padding: 14,
              borderRadius: 10,
              background: "#fff1f2",
              border: "1px solid #fecdd3",
              color: "#9f1239",
            }}
          >
            {error}
          </div>
        )}

        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>All Agents</h2>
              <p className="muted">
                {agents.length} agent
                {agents.length === 1 ? "" : "s"} available.
              </p>
            </div>

            <button
              type="button"
              onClick={loadAgents}
              disabled={loading}
              style={{
                border: "1px solid #d1d5db",
                background: "#fff",
                borderRadius: 10,
                padding: "10px 14px",
                cursor: loading ? "wait" : "pointer",
              }}
            >
              {loading ? "Refreshing..." : "Refresh"}
            </button>
          </div>

          {loading ? (
            <p className="muted">Loading agents...</p>
          ) : agents.length === 0 ? (
            <div className="empty">
              <div className="empty-icon">✦</div>

              <h3>No agents yet</h3>

              <p>
                Create your first agent to start building
                AgentForge.
              </p>

              <Link
                className="create-agent-button"
                to="/agents/new"
              >
                Create your first agent
              </Link>
            </div>
          ) : (
            <div className="agent-grid">
              {agents.map((agent) => (
                <Link
                  key={agent._id}
                  to={`/agents/${agent._id}`}
                  className="agent-card"
                >
                  <div className="agent-icon">AI</div>

                  <div>
                    <h3>{agent.name}</h3>

                    <p>
                      {agent.description || "No description"}
                    </p>
                  </div>

                  <div className="tags">
                    <span>{agent.status}</span>
                    <span>{agent.riskLevel}</span>
                    <span>{agent.model}</span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}

/* =====================================================
   MODULE PLACEHOLDER
   These pages are real routes now, so sidebar navigation
   will not fall back to the dashboard.
===================================================== */

function ModulePlaceholder({
  eyebrow,
  title,
  description,
  sections,
}: {
  eyebrow: string;
  title: string;
  description: string;
  sections: {
    title: string;
    description: string;
  }[];
}) {
  return (
    <div className="app">
      <Sidebar />

      <main className="main">
        <header>
          <div>
            <p className="eyebrow">{eyebrow}</p>

            <h1>{title}</h1>

            <p className="muted">{description}</p>
          </div>
        </header>

        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>Module Ready</h2>

              <p className="muted">
                This route is connected and ready for the next
                implementation stage.
              </p>
            </div>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns:
                "repeat(auto-fit, minmax(240px, 1fr))",
              gap: 16,
            }}
          >
            {sections.map((section) => (
              <div
                key={section.title}
                style={{
                  border: "1px solid #e5e7eb",
                  borderRadius: 14,
                  padding: 18,
                  background: "#ffffff",
                }}
              >
                <h3 style={{ marginTop: 0 }}>
                  {section.title}
                </h3>

                <p
                  className="muted"
                  style={{ marginBottom: 0 }}
                >
                  {section.description}
                </p>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}

/* =====================================================
   KNOWLEDGE
===================================================== */

function KnowledgePage() {
  return (
    <ModulePlaceholder
      eyebrow="KNOWLEDGE & RAG"
      title="Knowledge Base"
      description="Organize company documents and prepare them for retrieval by AI agents."
      sections={[
        {
          title: "Knowledge Bases",
          description:
            "Create separate knowledge collections for different teams, products or workflows.",
        },
        {
          title: "Document Ingestion",
          description:
            "The next stage will support PDF, DOCX and TXT upload, extraction and processing.",
        },
        {
          title: "Retrieval",
          description:
            "Prepared document chunks will later power semantic retrieval and grounded agent responses.",
        },
      ]}
    />
  );
}

/* =====================================================
   SETTINGS
===================================================== */

function SettingsPage() {
  return (
    <ModulePlaceholder
      eyebrow="PLATFORM SETTINGS"
      title="Settings"
      description="Manage AgentForge account, workspace and platform configuration."
      sections={[
        {
          title: "Profile",
          description:
            "Account details and user profile settings will live here.",
        },
        {
          title: "Security",
          description:
            "Authentication and security controls will be managed here.",
        },
        {
          title: "Workspace",
          description:
            "Organization-level configuration and governance defaults will be added here.",
        },
      ]}
    />
  );
}

/* =====================================================
   APPLICATION ROUTES
===================================================== */

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          {/* =================================================
              AUTHENTICATION
          ================================================= */}

          <Route
            path="/login"
            element={<Login />}
          />

          <Route
            path="/register"
            element={<Register />}
          />

          {/* =================================================
              DASHBOARD
          ================================================= */}

          <Route
            path="/"
            element={
              <ProtectedRoute>
                <Dashboard />
              </ProtectedRoute>
            }
          />

          {/* =================================================
              AGENTS
          ================================================= */}

          <Route
            path="/agents"
            element={
              <ProtectedRoute>
                <AgentsPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/agents/new"
            element={
              <ProtectedRoute>
                <AgentBuilder />
              </ProtectedRoute>
            }
          />

          <Route
            path="/agents/:id/edit"
            element={
              <ProtectedRoute>
                <AgentBuilder />
              </ProtectedRoute>
            }
          />

          <Route
            path="/agents/:id"
            element={
              <ProtectedRoute>
                <AgentDetails />
              </ProtectedRoute>
            }
          />

          {/* =================================================
              TOOLS
          ================================================= */}

          <Route
            path="/tools"
            element={
              <ProtectedRoute>
                <Tools />
              </ProtectedRoute>
            }
          />

          {/* =================================================
              WORKFLOWS
          ================================================= */}

          <Route
            path="/workflows"
            element={
              <ProtectedRoute>
                <Workflows />
              </ProtectedRoute>
            }
          />

          <Route
            path="/workflows/runs/:id"
            element={
              <ProtectedRoute>
                <WorkflowRun />
              </ProtectedRoute>
            }
          />

          {/* =================================================
              KNOWLEDGE
          ================================================= */}

          <Route
            path="/knowledge"
            element={
              <ProtectedRoute>
                <Knowledge />
              </ProtectedRoute>
            }
          />

          {/* =================================================
              EXECUTIONS
          ================================================= */}

          <Route
            path="/executions"
            element={
              <ProtectedRoute>
                <Executions />
              </ProtectedRoute>
            }
          />

          <Route
            path="/executions/:id"
            element={
              <ProtectedRoute>
                <ExecutionConversation />
              </ProtectedRoute>
            }
          />

          {/* =================================================
              HUMAN APPROVAL QUEUE
          ================================================= */}

          <Route
            path="/approvals"
            element={
              <ProtectedRoute>
                <ApprovalQueue />
              </ProtectedRoute>
            }
          />

          {/* =================================================
              AUDIT LOGS
          ================================================= */}

          <Route
            path="/audit-logs"
            element={
              <ProtectedRoute>
                <AuditLogs />
              </ProtectedRoute>
            }
          />

          {/* =================================================
              EVALUATIONS
          ================================================= */}

          <Route
            path="/evaluations"
            element={
              <ProtectedRoute>
                <Evaluations />
              </ProtectedRoute>
            }
          />

          {/* =================================================
              PRODUCTION MONITORING
          ================================================= */}

          <Route
            path="/monitoring"
            element={
              <ProtectedRoute>
                <Monitoring />
              </ProtectedRoute>
            }
          />

          {/* =================================================
              COST & USAGE
          ================================================= */}

          <Route
            path="/cost-usage"
            element={
              <ProtectedRoute>
                <CostUsage />
              </ProtectedRoute>
            }
          />

          {/* =================================================
              SETTINGS
          ================================================= */}

          <Route
            path="/settings"
            element={
              <ProtectedRoute>
                <SettingsPage />
              </ProtectedRoute>
            }
          />

          {/* =================================================
              FALLBACK
          ================================================= */}

          <Route
            path="*"
            element={
              <Navigate
                to="/"
                replace
              />
            }
          />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
