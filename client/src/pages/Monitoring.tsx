import { useEffect, useMemo, useState } from "react";
import axios from "axios";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock3,
  Database,
  Gauge,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Wrench,
  XCircle,
} from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import "./Monitoring.css";

const API = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

type MonitoringData = {
  metrics: {
    summary: {
      total: number;
      completed: number;
      failed: number;
      blocked: number;
      successRate: number | null;
      averageLatencyMs: number | null;
      inProgress: number;
      pendingApprovals: number;
    };
    agents: Array<{
      agentId: string;
      name: string;
      executions: number;
      completed: number;
      failed: number;
      successRate: number | null;
      averageLatencyMs: number | null;
    }>;
    tools: Array<{
      toolName: string;
      executions: number;
      failures: number;
      successRate: number | null;
      averageLatencyMs: number | null;
    }>;
    versions: Array<{
      agentId: string;
      agentName: string;
      versionId: string;
      versionNumber: number;
      name: string;
      executions: number;
      completed: number;
      failed: number;
      successRate: number | null;
      averageLatencyMs: number | null;
    }>;
    evaluations: Array<{
      agentId: string;
      agentName: string;
      score: number;
      createdAt: string;
    }>;
    rag: {
      searches: number;
      failures: number;
      failureRate: number;
      averageLatencyMs: number | null;
      chunksRetrieved: number;
    };
    approval: {
      total: number;
      pending: number;
      approved: number;
      rejected: number;
      averageWaitMs: number | null;
    };
  };
  rules: Array<{ id: string; name: string; severity: string; metric: string; threshold: number }>;
  alerts: Array<{
    _id: string;
    name: string;
    severity: string;
    status: string;
    metric: string;
    threshold: number;
    actual: number;
    message: string;
    createdAt: string;
    acknowledgedAt?: string;
    resolvedAt?: string;
  }>;
};

function formatDuration(milliseconds: number | null) {
  if (milliseconds === null) return "—";
  return milliseconds < 1000 ? `${Math.round(milliseconds)} ms` : `${(milliseconds / 1000).toFixed(1)} s`;
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

function severityClass(severity: string) {
  return severity.toLowerCase();
}

export default function Monitoring() {
  const { token } = useAuth();
  const [data, setData] = useState<MonitoringData | null>(null);
  const [days, setDays] = useState(30);
  const [loading, setLoading] = useState(true);
  const [updatingAlert, setUpdatingAlert] = useState("");
  const [error, setError] = useState("");

  async function loadData() {
    if (!token) return;
    setLoading(true);
    setError("");
    try {
      const response = await axios.get(`${API}/monitoring/overview?days=${days}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setData(response.data.data);
    } catch (loadError: any) {
      setError(loadError.response?.data?.message ?? "Monitoring data could not be loaded.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, [token, days]);

  async function updateAlert(alertId: string, status: string) {
    setUpdatingAlert(alertId);
    setError("");
    try {
      const response = await axios.patch(
        `${API}/monitoring/alerts/${alertId}`,
        { status },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setData((current) => current ? {
        ...current,
        alerts: current.alerts.map((alert) =>
          alert._id === alertId ? response.data.data : alert
        ),
      } : current);
    } catch (alertError: any) {
      setError(alertError.response?.data?.message ?? "Alert could not be updated.");
    } finally {
      setUpdatingAlert("");
    }
  }

  const metrics = data?.metrics;
  const alerts = data?.alerts ?? [];
  const openAlerts = alerts.filter((alert) => alert.status === "OPEN");
  const acknowledgedAlerts = alerts.filter((alert) => alert.status === "ACKNOWLEDGED");
  const resolvedAlerts = alerts.filter((alert) => alert.status === "RESOLVED");
  const health = useMemo(() => {
    if (!metrics) return "—";
    const failureRate = metrics.summary.total
      ? (metrics.summary.failed / metrics.summary.total) * 100
      : 0;
    return failureRate <= 20 && (metrics.summary.averageLatencyMs ?? 0) <= 10000 ? "Healthy" : "Warning";
  }, [metrics]);

  return (
    <div className="monitoring-page">
      <header className="monitoring-header">
        <div>
          <p className="eyebrow">OPERATIONS / PRODUCTION MONITORING</p>
          <h1>AgentForge Monitoring</h1>
          <p className="muted">Reliability, performance, governance and alert history across your agents.</p>
        </div>
        <div className="monitoring-controls">
          <label>
            <SlidersHorizontal size={15} />
            <select value={days} onChange={(event) => setDays(Number(event.target.value))}>
              <option value={7}>Last 7 days</option>
              <option value={30}>Last 30 days</option>
              <option value={90}>Last 90 days</option>
            </select>
          </label>
          <button type="button" onClick={loadData} disabled={loading}>
            <RefreshCw size={15} className={loading ? "spin" : ""} /> Refresh
          </button>
        </div>
      </header>

      {error && <div className="monitoring-error">{error}</div>}

      <section className="monitoring-health-grid">
        <article className="monitoring-card health-card">
          <div className="monitoring-card-icon"><Activity size={20} /></div>
          <span>System health</span>
          <strong>{health}</strong>
          <small>{metrics?.summary.total ?? 0} executions analyzed</small>
        </article>
        <article className="monitoring-card">
          <div className="monitoring-card-icon success"><CheckCircle2 size={20} /></div>
          <span>Success rate</span>
          <strong>{metrics?.summary.successRate == null ? "—" : `${metrics.summary.successRate}%`}</strong>
          <small>{metrics?.summary.completed ?? 0} completed</small>
        </article>
        <article className="monitoring-card">
          <div className="monitoring-card-icon danger"><XCircle size={20} /></div>
          <span>Failed / blocked</span>
          <strong>{metrics?.summary.failed ?? 0}</strong>
          <small>{metrics?.summary.blocked ?? 0} blocked by policy</small>
        </article>
        <article className="monitoring-card">
          <div className="monitoring-card-icon performance"><Gauge size={20} /></div>
          <span>Average latency</span>
          <strong>{formatDuration(metrics?.summary.averageLatencyMs ?? null)}</strong>
          <small>{metrics?.summary.inProgress ?? 0} currently active</small>
        </article>
      </section>

      <section className="monitoring-grid">
        <article className="monitoring-panel">
          <div className="monitoring-panel-heading">
            <div><p className="eyebrow">EXECUTION HEALTH</p><h2>Agent reliability</h2></div>
            <Activity size={18} />
          </div>
          <div className="monitoring-table-wrap">
            <table>
              <thead><tr><th>Agent</th><th>Runs</th><th>Success</th><th>Failures</th><th>Avg. latency</th></tr></thead>
              <tbody>
                {metrics?.agents.map((agent) => (
                  <tr key={agent.agentId}>
                    <td><strong>{agent.name}</strong></td>
                    <td>{agent.executions}</td>
                    <td>{agent.successRate === null ? "—" : `${agent.successRate}%`}</td>
                    <td>{agent.failed}</td>
                    <td>{formatDuration(agent.averageLatencyMs)}</td>
                  </tr>
                ))}
                {!metrics?.agents.length && <tr><td colSpan={5} className="monitoring-empty">No agent execution data yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </article>

        <article className="monitoring-panel">
          <div className="monitoring-panel-heading">
            <div><p className="eyebrow">TOOL HEALTH</p><h2>Tool reliability</h2></div>
            <Wrench size={18} />
          </div>
          <div className="monitoring-table-wrap">
            <table>
              <thead><tr><th>Tool</th><th>Calls</th><th>Success</th><th>Failures</th><th>Latency</th></tr></thead>
              <tbody>
                {metrics?.tools.map((tool) => (
                  <tr key={tool.toolName}>
                    <td><strong>{tool.toolName}</strong></td>
                    <td>{tool.executions}</td>
                    <td>{tool.successRate === null ? "—" : `${tool.successRate}%`}</td>
                    <td>{tool.failures}</td>
                    <td>{formatDuration(tool.averageLatencyMs)}</td>
                  </tr>
                ))}
                {!metrics?.tools.length && <tr><td colSpan={5} className="monitoring-empty">No tool activity yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </article>
      </section>

      <section className="monitoring-grid monitoring-grid-three">
        <article className="monitoring-panel">
          <div className="monitoring-panel-heading">
            <div><p className="eyebrow">RAG / KNOWLEDGE</p><h2>Retrieval health</h2></div>
            <Database size={18} />
          </div>
          <div className="monitoring-signal-list">
            <div><span>Searches</span><strong>{metrics?.rag.searches ?? 0}</strong></div>
            <div><span>Retrieval failures</span><strong>{metrics?.rag.failures ?? 0}</strong></div>
            <div><span>Failure rate</span><strong>{metrics?.rag.failureRate ?? 0}%</strong></div>
            <div><span>Average latency</span><strong>{formatDuration(metrics?.rag.averageLatencyMs ?? null)}</strong></div>
            <div><span>Chunks retrieved</span><strong>{metrics?.rag.chunksRetrieved ?? 0}</strong></div>
          </div>
        </article>

        <article className="monitoring-panel">
          <div className="monitoring-panel-heading">
            <div><p className="eyebrow">EVALUATION</p><h2>Quality monitoring</h2></div>
            <ShieldCheck size={18} />
          </div>
          <div className="monitoring-evaluation-list">
            {metrics?.evaluations.map((evaluation) => (
              <div key={`${evaluation.agentId}-${evaluation.createdAt}`}>
                <span><strong>{evaluation.agentName}</strong><small>{formatDate(evaluation.createdAt)}</small></span>
                <strong>{evaluation.score}%</strong>
              </div>
            ))}
            {!metrics?.evaluations.length && <div className="monitoring-empty">No evaluation scores yet.</div>}
          </div>
        </article>

        <article className="monitoring-panel">
          <div className="monitoring-panel-heading">
            <div><p className="eyebrow">VERSION HEALTH</p><h2>Version performance</h2></div>
            <Clock3 size={18} />
          </div>
          <div className="monitoring-version-list">
            {metrics?.versions.map((version) => (
              <div key={version.versionId}>
                <span><strong>{version.agentName}</strong><small>Version {version.versionNumber} · {version.name}</small></span>
                <strong>{version.successRate === null ? "—" : `${version.successRate}%`}</strong>
              </div>
            ))}
            {!metrics?.versions.length && <div className="monitoring-empty">No version execution data yet.</div>}
          </div>
        </article>
      </section>

      <section className="monitoring-panel alert-panel">
        <div className="monitoring-panel-heading">
          <div><p className="eyebrow">ALERT ENGINE</p><h2>Alert history</h2></div>
          <span className="alert-count">{openAlerts.length} open</span>
        </div>
        <div className="monitoring-alert-list">
          {alerts.map((alert) => (
            <article className={`monitoring-alert ${severityClass(alert.severity)}`} key={alert._id}>
              <div className="monitoring-alert-icon"><AlertTriangle size={18} /></div>
              <div className="monitoring-alert-copy">
                <div><strong>{alert.name}</strong><span className={`status-badge ${alert.status.toLowerCase()}`}>{alert.status}</span></div>
                <p>{alert.message}</p>
                <small>Detected {formatDate(alert.createdAt)} · Actual {alert.actual.toFixed(1)} · Threshold {alert.threshold}</small>
              </div>
              <div className="monitoring-alert-actions">
                {alert.status === "OPEN" && (
                  <button type="button" onClick={() => updateAlert(alert._id, "ACKNOWLEDGED")} disabled={updatingAlert === alert._id}>
                    Acknowledge
                  </button>
                )}
                {alert.status !== "RESOLVED" && (
                  <button type="button" className="resolve-button" onClick={() => updateAlert(alert._id, "RESOLVED")} disabled={updatingAlert === alert._id}>
                    Resolve
                  </button>
                )}
              </div>
            </article>
          ))}
          {!alerts.length && <div className="monitoring-empty">No alerts have been generated yet.</div>}
        </div>
        <div className="monitoring-alert-summary">
          <span><strong>{openAlerts.length}</strong> open</span>
          <span><strong>{acknowledgedAlerts.length}</strong> acknowledged</span>
          <span><strong>{resolvedAlerts.length}</strong> resolved</span>
        </div>
      </section>
    </div>
  );
}
