import { useEffect, useMemo, useState } from "react";
import axios from "axios";
import {
  Activity,
  AlertTriangle,
  Coins,
  Database,
  Gauge,
  Hash,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

import { useAuth } from "../auth/AuthContext";
import "./CostUsage.css";

const API = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

type CostData = {
  rangeDays: number;
  currency: string;
  summary: {
    executions: number;
    totalCost: number;
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    averageCost: number | null;
    costReportedRuns: number;
  };
  trend: Array<{
    date: string;
    spend: number;
    tokens: number;
    executions: number;
  }>;
  agents: Array<{
    agentId: string;
    name: string;
    executions: number;
    spend: number;
    tokens: number;
  }>;
  models: Array<{
    _id: string;
    executions: number;
    spend: number;
    tokens: number;
  }>;
  versions: Array<{
    versionId: string;
    versionNumber: number;
    name: string;
    executions: number;
    spend: number;
  }>;
  recentExecutions: Array<{
    _id: string;
    agentId: string;
    agentName: string;
    model: string;
    estimatedCost: number;
    promptTokens: number;
    completionTokens: number;
    createdAt: string;
  }>;
  limits: {
    allowed: boolean;
    dailySpend: number;
    dailyBudget?: number;
    dailyTokens: number;
    dailyTokenLimit?: number;
    dailyUsagePercent: number;
    tokenUsagePercent: number;
    message?: string;
  };
  pricing: {
    source: string;
    defaultCurrency: string;
    dailyBudget?: number;
    dailyTokenLimit?: number;
    ollamaIsBillable: boolean;
  };
};

function formatCurrency(value: number, currency: string) {
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
    maximumFractionDigits: 4,
  }).format(value);
}

function formatNumber(value: number) {
  return new Intl.NumberFormat().format(value);
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
  }).format(new Date(value));
}

export default function CostUsage() {
  const { token } = useAuth();
  const [data, setData] = useState<CostData | null>(null);
  const [days, setDays] = useState(30);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function loadData() {
    if (!token) return;
    setLoading(true);
    setError("");
    try {
      const response = await axios.get(`${API}/cost/overview?days=${days}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setData(response.data.data);
    } catch (loadError: any) {
      setError(loadError.response?.data?.message ?? "Cost data could not be loaded.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, [token, days]);

  const maxSpend = useMemo(
    () => Math.max(1, ...(data?.trend.map((point) => point.spend) ?? [])),
    [data]
  );
  const budget = data?.limits.dailyBudget;
  const tokenLimit = data?.limits.dailyTokenLimit;
  const budgetRemaining = budget === undefined
    ? null
    : Math.max(0, budget - data!.limits.dailySpend);
  const tokenRemaining = tokenLimit === undefined
    ? null
    : Math.max(0, tokenLimit - data!.limits.dailyTokens);

  if (loading && !data) {
    return (
      <div className="cost-page">
        <div className="cost-loading">Loading cost and usage...</div>
      </div>
    );
  }

  return (
    <div className="cost-page">
      <header className="cost-header">
        <div>
          <p className="eyebrow">FINANCE / MODEL USAGE</p>
          <h1>Cost & Usage</h1>
          <p className="muted">Track model tokens, estimated spend, and allocation limits.</p>
        </div>
        <div className="cost-controls">
          <label>
            <Activity size={15} />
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

      {error && <div className="cost-error">{error}</div>}

      <section className="cost-notice">
        <ShieldCheck size={19} />
        <div>
          <strong>Local model billing is disabled by default</strong>
          <p>Ollama runs are reported as zero-cost. Configure MODEL_COSTS_JSON to add cloud-model rates; costs are estimates based on model token counts.</p>
        </div>
      </section>

      <section className="cost-kpis">
        <article className="cost-card cost-card-primary">
          <span className="cost-icon"><Coins size={20} /></span>
          <span>Total estimated cost</span>
          <strong>{formatCurrency(data!.summary.totalCost, data!.currency)}</strong>
          <small>{data!.summary.executions} completed executions</small>
        </article>
        <article className="cost-card">
          <span className="cost-icon token"><Hash size={20} /></span>
          <span>Total tokens</span>
          <strong>{formatNumber(data!.summary.totalTokens)}</strong>
          <small>{formatNumber(data!.summary.promptTokens)} prompt · {formatNumber(data!.summary.completionTokens)} completion</small>
        </article>
        <article className="cost-card">
          <span className="cost-icon average"><Gauge size={20} /></span>
          <span>Average execution cost</span>
          <strong>{data!.summary.averageCost === null ? "—" : formatCurrency(data!.summary.averageCost, data!.currency)}</strong>
          <small>Across completed runs</small>
        </article>
        <article className="cost-card">
          <span className="cost-icon model"><Sparkles size={20} /></span>
          <span>Models in use</span>
          <strong>{data!.models.length}</strong>
          <small>Reported model usage</small>
        </article>
      </section>

      <section className="cost-grid">
        <article className="cost-panel">
          <div className="cost-panel-heading">
            <div><p className="eyebrow">SPEND TREND</p><h2>Daily cost & tokens</h2></div>
            <Activity size={18} />
          </div>
          <div className="cost-chart">
            {data!.trend.map((point) => (
              <div className="cost-chart-column" key={point.date}>
                <div className="cost-chart-value">
                  {point.spend > 0 ? formatCurrency(point.spend, data!.currency) : "—"}
                </div>
                <div className="cost-chart-bar" style={{ height: `${Math.max(3, (point.spend / maxSpend) * 100)}%` }} />
                <span>{formatDate(point.date)}</span>
              </div>
            ))}
          </div>
          <div className="cost-chart-legend"><span><i className="cost-legend-spend" /> Estimated spend</span><span>{data!.summary.totalTokens.toLocaleString()} total tokens</span></div>
        </article>

        <article className="cost-panel">
          <div className="cost-panel-heading">
            <div><p className="eyebrow">USAGE LIMITS</p><h2>Daily allocation</h2></div>
            <ShieldCheck size={18} />
          </div>
          <div className={`limit-status ${data!.limits.allowed ? "allowed" : "blocked"}`}>
            <strong>{data!.limits.allowed ? "Within limits" : "Limit reached"}</strong>
            <span>{data!.limits.message ?? "New executions are accepted."}</span>
          </div>

          <div className="limit-row">
            <div><span>Cost budget</span><strong>{budget === undefined ? "Unlimited" : formatCurrency(budget, data!.currency)}</strong></div>
            <div className="limit-track"><span style={{ width: `${data!.limits.dailyUsagePercent}%` }} /></div>
            <small>{formatCurrency(data!.limits.dailySpend, data!.currency)} used · {budgetRemaining === null ? "No cap" : formatCurrency(budgetRemaining, data!.currency)} remaining</small>
          </div>

          <div className="limit-row">
            <div><span>Token limit</span><strong>{tokenLimit === undefined ? "Unlimited" : formatNumber(tokenLimit)}</strong></div>
            <div className="limit-track tokens"><span style={{ width: `${data!.limits.tokenUsagePercent}%` }} /></div>
            <small>{formatNumber(data!.limits.dailyTokens)} used · {tokenRemaining === null ? "No cap" : formatNumber(tokenRemaining)} remaining</small>
          </div>
        </article>
      </section>

      <section className="cost-grid cost-grid-three">
        <article className="cost-panel">
          <div className="cost-panel-heading"><div><p className="eyebrow">BY AGENT</p><h2>Agent spend</h2></div><Database size={18} /></div>
          <div className="cost-breakdown-list">
            {data!.agents.map((agent) => (
              <div className="cost-breakdown-row" key={agent.agentId}>
                <span><strong>{agent.name}</strong><small>{agent.executions} executions · {formatNumber(agent.tokens)} tokens</small></span>
                <strong>{formatCurrency(agent.spend, data!.currency)}</strong>
              </div>
            ))}
            {!data!.agents.length && <div className="cost-empty">No completed agent executions.</div>}
          </div>
        </article>

        <article className="cost-panel">
          <div className="cost-panel-heading"><div><p className="eyebrow">BY MODEL</p><h2>Model usage</h2></div><Sparkles size={18} /></div>
          <div className="cost-breakdown-list">
            {data!.models.map((model) => (
              <div className="cost-breakdown-row" key={model._id}>
                <span><strong>{model._id}</strong><small>{model.executions} executions · {formatNumber(model.tokens)} tokens</small></span>
                <strong>{formatCurrency(model.spend, data!.currency)}</strong>
              </div>
            ))}
            {!data!.models.length && <div className="cost-empty">No model usage recorded.</div>}
          </div>
        </article>

        <article className="cost-panel">
          <div className="cost-panel-heading"><div><p className="eyebrow">BY VERSION</p><h2>Version spend</h2></div><Activity size={18} /></div>
          <div className="cost-breakdown-list">
            {data!.versions.map((version) => (
              <div className="cost-breakdown-row" key={version.versionId}>
                <span><strong>v{version.versionNumber} · {version.name}</strong><small>{version.executions} executions</small></span>
                <strong>{formatCurrency(version.spend, data!.currency)}</strong>
              </div>
            ))}
            {!data!.versions.length && <div className="cost-empty">No version usage recorded.</div>}
          </div>
        </article>
      </section>

      <section className="cost-panel cost-recent-panel">
        <div className="cost-panel-heading"><div><p className="eyebrow">RECENT USAGE</p><h2>Latest completed executions</h2></div><AlertTriangle size={18} /></div>
        <div className="cost-recent-list">
          {data!.recentExecutions.map((execution) => (
            <div className="cost-recent-row" key={execution._id}>
              <span className="cost-recent-agent"><strong>{execution.agentName}</strong><small>{formatDate(execution.createdAt)} · {execution.model}</small></span>
              <span className="cost-recent-tokens">{formatNumber(execution.promptTokens + execution.completionTokens)} tokens</span>
              <strong>{formatCurrency(execution.estimatedCost, data!.currency)}</strong>
            </div>
          ))}
          {!data!.recentExecutions.length && <div className="cost-empty">No completed executions in this period.</div>}
        </div>
      </section>
    </div>
  );
}
