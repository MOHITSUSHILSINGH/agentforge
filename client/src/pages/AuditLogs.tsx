import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { Link } from "react-router-dom";
import axios from "axios";

import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  ExternalLink,
  FileSearch,
  Filter,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShieldX,
  Terminal,
  UserRound,
  X,
  Zap,
} from "lucide-react";

import { useAuth } from "../auth/AuthContext";
import "./AuditLogs.css";

const API = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

type AuditEventType =
  | "EXECUTION_STARTED"
  | "TOOL_SELECTED"
  | "TOOL_ALLOWED"
  | "TOOL_BLOCKED"
  | "APPROVAL_REQUESTED"
  | "APPROVAL_GRANTED"
  | "APPROVAL_REJECTED"
  | "TOOL_EXECUTED"
  | "TOOL_FAILED"
  | "RAG_SEARCHED"
  | "EXECUTION_COMPLETED"
  | "EXECUTION_FAILED";

type AuditOutcome =
  | "SUCCESS"
  | "BLOCKED"
  | "PENDING"
  | "FAILED"
  | "INFO";

type AuditRiskLevel =
  | "LOW"
  | "MEDIUM"
  | "HIGH"
  | "CRITICAL";

type PopulatedAgent = {
  _id: string;
  name?: string;
  description?: string;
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
  riskLevel?: string;
  requiresApproval?: boolean;
};

type PopulatedUser = {
  _id: string;
  name?: string;
  email?: string;
  role?: string;
};

type PopulatedExecution = {
  _id: string;
  input?: string;
  output?: string;
  status?: string;
  error?: string;
  createdAt?: string;
  startedAt?: string;
  completedAt?: string;
};

type AuditLog = {
  _id: string;
  eventType: AuditEventType;
  outcome: AuditOutcome;

  executionId?: string | PopulatedExecution;
  agentId?: string | PopulatedAgent;
  userId?: string | PopulatedUser;
  toolId?: string | PopulatedTool;

  agentName?: string;
  toolName?: string;
  action?: string;

  riskLevel?: AuditRiskLevel;
  requiresApproval?: boolean;

  inputSummary?: string;
  decisionReason?: string;

  metadata?: Record<string, unknown>;

  createdAt: string;
  updatedAt: string;
};

type Pagination = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
};

type EventFilter = "ALL" | AuditEventType;
type OutcomeFilter = "ALL" | AuditOutcome;
type RiskFilter = "ALL" | AuditRiskLevel;

const EVENT_ORDER: AuditEventType[] = [
  "EXECUTION_STARTED",
  "TOOL_SELECTED",
  "TOOL_ALLOWED",
  "APPROVAL_REQUESTED",
  "APPROVAL_GRANTED",
  "TOOL_EXECUTED",
  "TOOL_BLOCKED",
  "APPROVAL_REJECTED",
  "TOOL_FAILED",
  "RAG_SEARCHED",
  "EXECUTION_COMPLETED",
  "EXECUTION_FAILED",
];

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
  value:
    | string
    | PopulatedExecution
    | undefined
) {
  return value && typeof value !== "string"
    ? value
    : null;
}

function getAgent(
  value:
    | string
    | PopulatedAgent
    | undefined
) {
  return value && typeof value !== "string"
    ? value
    : null;
}

function getTool(
  value:
    | string
    | PopulatedTool
    | undefined
) {
  return value && typeof value !== "string"
    ? value
    : null;
}

function getUser(
  value:
    | string
    | PopulatedUser
    | undefined
) {
  return value && typeof value !== "string"
    ? value
    : null;
}

function formatDate(
  value?: string
) {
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

function formatTime(
  value?: string
) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return new Intl.DateTimeFormat(
    "en-IN",
    {
      timeStyle: "short",
    }
  ).format(date);
}

function formatRelativeDate(
  value?: string
) {
  if (!value) return "";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  const now = new Date();
  const start = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  );
  const target = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate()
  );

  const diffDays = Math.round(
    (start.getTime() - target.getTime()) /
      86400000
  );

  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 7) {
    return `${diffDays} days ago`;
  }

  return new Intl.DateTimeFormat(
    "en-IN",
    {
      dateStyle: "medium",
    }
  ).format(date);
}

function shortId(
  value?: string
) {
  if (!value) return "—";
  if (value.length <= 18) return value;

  return `${value.slice(0, 8)}…${value.slice(-7)}`;
}

function eventLabel(
  eventType: AuditEventType
) {
  return eventType
    .replaceAll("_", " ")
    .toLowerCase()
    .replace(/\b\w/g, (char) =>
      char.toUpperCase()
    );
}

function eventGroupLabel(
  eventType: AuditEventType
) {
  if (
    eventType.startsWith("EXECUTION")
  ) {
    return "Execution";
  }

  if (
    eventType.startsWith("APPROVAL")
  ) {
    return "Approval";
  }

  if (
    eventType.startsWith("TOOL")
  ) {
    return "Tool";
  }

  if (eventType.startsWith("RAG")) {
    return "Knowledge Retrieval";
  }

  return "Governance";
}

function eventTone(
  eventType: AuditEventType
) {
  switch (eventType) {
    case "TOOL_BLOCKED":
    case "TOOL_FAILED":
    case "EXECUTION_FAILED":
    case "APPROVAL_REJECTED":
      return "danger";

    case "APPROVAL_REQUESTED":
      return "warning";

    case "APPROVAL_GRANTED":
    case "TOOL_ALLOWED":
    case "TOOL_EXECUTED":
    case "EXECUTION_COMPLETED":
      return "success";

    default:
      return "info";
  }
}

function eventIcon(
  eventType: AuditEventType
) {
  switch (eventType) {
    case "TOOL_BLOCKED":
    case "TOOL_FAILED":
    case "EXECUTION_FAILED":
    case "APPROVAL_REJECTED":
      return <ShieldX size={16} />;

    case "APPROVAL_REQUESTED":
      return <Clock3 size={16} />;

    case "APPROVAL_GRANTED":
      return <ShieldCheck size={16} />;

    case "TOOL_EXECUTED":
      return <Zap size={16} />;

    case "EXECUTION_STARTED":
    case "EXECUTION_COMPLETED":
      return <Activity size={16} />;

    case "TOOL_SELECTED":
    case "TOOL_ALLOWED":
      return <Terminal size={16} />;

    default:
      return <Activity size={16} />;
  }
}

function outcomeTone(
  outcome: AuditOutcome
) {
  switch (outcome) {
    case "SUCCESS":
      return "success";

    case "BLOCKED":
    case "FAILED":
      return "danger";

    case "PENDING":
      return "warning";

    default:
      return "neutral";
  }
}

function riskTone(
  risk?: AuditRiskLevel
) {
  switch (risk) {
    case "LOW":
      return "low";
    case "MEDIUM":
      return "medium";
    case "HIGH":
      return "high";
    case "CRITICAL":
      return "critical";
    default:
      return "none";
  }
}

function groupLogsByDay(
  logs: AuditLog[]
) {
  const groups = new Map<
    string,
    AuditLog[]
  >();

  logs.forEach((log) => {
    const date = new Date(log.createdAt);

    const key = Number.isNaN(
      date.getTime()
    )
      ? "Unknown date"
      : new Intl.DateTimeFormat(
          "en-IN",
          {
            dateStyle: "full",
          }
        ).format(date);

    const existing =
      groups.get(key) ?? [];

    existing.push(log);
    groups.set(key, existing);
  });

  return Array.from(
    groups.entries()
  );
}

export default function AuditLogs() {
  const {
    token,
    user,
    logout,
  } = useAuth();

  const [logs, setLogs] =
    useState<AuditLog[]>([]);

  const [executionTrace, setExecutionTrace] =
    useState<AuditLog[]>([]);

  const [selectedId, setSelectedId] =
    useState<string | null>(null);

  const [selectedLog, setSelectedLog] =
    useState<AuditLog | null>(null);

  const [loading, setLoading] =
    useState(true);

  const [refreshing, setRefreshing] =
    useState(false);

  const [detailLoading, setDetailLoading] =
    useState(false);

  const [traceLoading, setTraceLoading] =
    useState(false);

  const [error, setError] =
    useState("");

  const [search, setSearch] =
    useState("");

  const [eventFilter, setEventFilter] =
    useState<EventFilter>("ALL");

  const [outcomeFilter, setOutcomeFilter] =
    useState<OutcomeFilter>("ALL");

  const [riskFilter, setRiskFilter] =
    useState<RiskFilter>("ALL");

  const [filtersOpen, setFiltersOpen] =
    useState(false);

  const [pagination, setPagination] =
    useState<Pagination>({
      page: 1,
      limit: 25,
      total: 0,
      totalPages: 1,
      hasNextPage: false,
      hasPreviousPage: false,
    });

  const isAuthorized =
    user?.role === "OWNER" ||
    user?.role === "ADMIN";

  const loadLogs = useCallback(
    async (
      page = 1,
      showLoader = true
    ) => {
      if (!token || !isAuthorized) {
        return;
      }

      try {
        if (showLoader) {
          setLoading(true);
        }

        setRefreshing(true);
        setError("");

        const params: Record<
          string,
          string | number
        > = {
          page,
          limit: 25,
        };

        if (search.trim()) {
          params.search =
            search.trim();
        }

        if (eventFilter !== "ALL") {
          params.eventType =
            eventFilter;
        }

        if (outcomeFilter !== "ALL") {
          params.outcome =
            outcomeFilter;
        }

        if (riskFilter !== "ALL") {
          params.riskLevel =
            riskFilter;
        }

        const response =
          await axios.get(
            `${API}/audit-logs`,
            {
              params,
              headers: {
                Authorization:
                  `Bearer ${token}`,
              },
            }
          );

        const nextLogs =
          (response.data.data ??
            []) as AuditLog[];

        const nextPagination =
          (response.data.pagination ??
            {}) as Partial<Pagination>;

        setLogs(nextLogs);

        setPagination({
          page:
            nextPagination.page ??
            page,
          limit:
            nextPagination.limit ??
            25,
          total:
            nextPagination.total ??
            nextLogs.length,
          totalPages:
            nextPagination.totalPages ??
            1,
          hasNextPage:
            nextPagination.hasNextPage ??
            false,
          hasPreviousPage:
            nextPagination.hasPreviousPage ??
            false,
        });

        setSelectedId(
          (current) => {
            if (
              current &&
              nextLogs.some(
                (log) =>
                  log._id === current
              )
            ) {
              return current;
            }

            return (
              nextLogs[0]?._id ??
              null
            );
          }
        );
      } catch (err: any) {
        console.error(
          "Failed to load audit logs:",
          err
        );

        setError(
          err.response?.data?.message ||
            "Failed to load audit logs."
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [
      token,
      isAuthorized,
      search,
      eventFilter,
      outcomeFilter,
      riskFilter,
    ]
  );

  const loadSelectedLog =
    useCallback(
      async (id: string) => {
        if (!token || !id) {
          return;
        }

        try {
          setDetailLoading(true);
          setTraceLoading(true);

          const detailPromise =
            axios.get(
              `${API}/audit-logs/${id}`,
              {
                headers: {
                  Authorization:
                    `Bearer ${token}`,
                },
              }
            );

          const detailResponse =
            await detailPromise;

          const detail =
            (detailResponse.data.data ??
              null) as AuditLog | null;

          setSelectedLog(detail);

          const executionId = detail
            ? asId(detail.executionId)
            : "";

          if (executionId) {
            try {
              const traceResponse =
                await axios.get(
                  `${API}/audit-logs`,
                  {
                    params: {
                      executionId,
                      limit: 100,
                    },
                    headers: {
                      Authorization:
                        `Bearer ${token}`,
                    },
                  }
                );

              const trace =
                (traceResponse.data.data ??
                  []) as AuditLog[];

              const ordered = [
                ...trace,
              ].sort(
                (a, b) =>
                  new Date(
                    a.createdAt
                  ).getTime() -
                  new Date(
                    b.createdAt
                  ).getTime()
              );

              setExecutionTrace(
                ordered
              );
            } catch (traceError) {
              console.error(
                "Failed to load execution trace:",
                traceError
              );
              setExecutionTrace([]);
            }
          } else {
            setExecutionTrace([]);
          }
        } catch (err: any) {
          console.error(
            "Failed to load audit detail:",
            err
          );

          setSelectedLog(null);
          setExecutionTrace([]);

          setError(
            err.response?.data?.message ||
              "Failed to load audit details."
          );
        } finally {
          setDetailLoading(false);
          setTraceLoading(false);
        }
      },
      [token]
    );

  useEffect(() => {
    if (
      token &&
      isAuthorized
    ) {
      loadLogs(1, true);
    }
  }, [
    token,
    isAuthorized,
  ]);

  useEffect(() => {
    if (
      !token ||
      !isAuthorized
    ) {
      return;
    }

    const timer =
      window.setTimeout(() => {
        loadLogs(1, false);
      }, 350);

    return () => {
      window.clearTimeout(
        timer
      );
    };
  }, [
    search,
    eventFilter,
    outcomeFilter,
    riskFilter,
    token,
    isAuthorized,
    loadLogs,
  ]);

  useEffect(() => {
    if (!selectedId) {
      setSelectedLog(null);
      setExecutionTrace([]);
      return;
    }

    loadSelectedLog(
      selectedId
    );
  }, [
    selectedId,
    loadSelectedLog,
  ]);

  const stats = useMemo(
    () => ({
      total: pagination.total,
      success: logs.filter(
        (log) =>
          log.outcome === "SUCCESS"
      ).length,
      blocked: logs.filter(
        (log) =>
          log.outcome === "BLOCKED"
      ).length,
      approvals: logs.filter(
        (log) =>
          log.eventType.startsWith(
            "APPROVAL_"
          )
      ).length,
      failed: logs.filter(
        (log) =>
          log.outcome === "FAILED"
      ).length,
    }),
    [logs, pagination.total]
  );

  const groupedLogs = useMemo(
    () => groupLogsByDay(logs),
    [logs]
  );

  const activeFilterCount = [
    eventFilter !== "ALL",
    outcomeFilter !== "ALL",
    riskFilter !== "ALL",
  ].filter(Boolean).length;

  const selectedExecution =
    getExecution(
      selectedLog?.executionId
    );

  const selectedAgent =
    getAgent(
      selectedLog?.agentId
    );

  const selectedTool =
    getTool(
      selectedLog?.toolId
    );

  const selectedUser =
    getUser(
      selectedLog?.userId
    );

  const clearFilters = () => {
    setSearch("");
    setEventFilter("ALL");
    setOutcomeFilter("ALL");
    setRiskFilter("ALL");
  };

  if (!isAuthorized) {
    return (
      <div className="auth-page">
        <div className="audit-access-denied">
          <div className="audit-access-icon">
            <ShieldAlert
              size={28}
            />
          </div>

          <p className="eyebrow">
            GOVERNANCE CONTROL
          </p>

          <h1>
            Audit access restricted
          </h1>

          <p className="muted">
            Audit logs are available
            only to OWNER and ADMIN
            users.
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
    <div className="app audit-app">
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

          <Link to="/knowledge">
            Knowledge
          </Link>

          <Link to="/executions">
            Executions
          </Link>

          <Link to="/approvals">
            Approvals
          </Link>

          <Link
            className="active"
            to="/audit-logs"
          >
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

      <main className="main audit-main">
        <header className="audit-header">
          <div>
            <div className="audit-title-row">
              <div className="audit-title-icon">
                <Activity size={19} />
              </div>

              <div>
                <p className="eyebrow">
                  GOVERNANCE &amp;
                  OBSERVABILITY
                </p>

                <h1>
                  Audit Logs
                </h1>
              </div>
            </div>

            <p className="muted audit-subtitle">
              A complete activity trail for
              agent executions, tool decisions,
              approvals and governance outcomes.
            </p>
          </div>

          <div className="audit-header-actions">
            <div className="audit-live-pill">
              <span />
              Live data
            </div>

            <button
              type="button"
              className="audit-refresh-button"
              onClick={() =>
                loadLogs(
                  pagination.page,
                  true
                )
              }
              disabled={
                refreshing
              }
            >
              <RefreshCw
                size={16}
                className={
                  refreshing
                    ? "audit-spin"
                    : ""
                }
              />
              {refreshing
                ? "Refreshing"
                : "Refresh"}
            </button>
          </div>
        </header>

        {error && (
          <div className="audit-alert audit-alert-error">
            <AlertTriangle
              size={17}
            />

            <span>
              {error}
            </span>

            <button
              type="button"
              onClick={() =>
                setError("")
              }
            >
              <X size={16} />
            </button>
          </div>
        )}

        <section className="audit-stats">
          <div className="audit-stat-card">
            <div className="audit-stat-icon">
              <Activity size={18} />
            </div>

            <div className="audit-stat-copy">
              <span>Total events</span>
              <strong>{stats.total}</strong>
              <small>Across all pages</small>
            </div>
          </div>

          <div className="audit-stat-card">
            <div className="audit-stat-icon audit-stat-success">
              <CheckCircle2
                size={18}
              />
            </div>

            <div className="audit-stat-copy">
              <span>Successful</span>
              <strong>{stats.success}</strong>
              <small>On current page</small>
            </div>
          </div>

          <div className="audit-stat-card">
            <div className="audit-stat-icon audit-stat-warning">
              <ShieldCheck
                size={18}
              />
            </div>

            <div className="audit-stat-copy">
              <span>Approval activity</span>
              <strong>{stats.approvals}</strong>
              <small>On current page</small>
            </div>
          </div>

          <div className="audit-stat-card">
            <div className="audit-stat-icon audit-stat-danger">
              <ShieldX
                size={18}
              />
            </div>

            <div className="audit-stat-copy">
              <span>Failed / blocked</span>
              <strong>
                {stats.failed +
                  stats.blocked}
              </strong>
              <small>On current page</small>
            </div>
          </div>
        </section>

        <section className="audit-toolbar">
          <div className="audit-search-wrap">
            <Search size={17} />

            <input
              type="text"
              placeholder="Search agents, tools, actions or decision reasons..."
              value={search}
              onChange={(event) =>
                setSearch(
                  event.target.value
                )
              }
            />

            {search && (
              <button
                type="button"
                className="audit-search-clear"
                onClick={() =>
                  setSearch("")
                }
              >
                <X size={14} />
              </button>
            )}
          </div>

          <button
            type="button"
            className={`audit-filter-toggle ${
              filtersOpen ||
              activeFilterCount > 0
                ? "active"
                : ""
            }`}
            onClick={() =>
              setFiltersOpen(
                (value) => !value
              )
            }
          >
            <Filter size={16} />
            Filters

            {activeFilterCount > 0 && (
              <span>
                {activeFilterCount}
              </span>
            )}

            <ChevronDown
              size={15}
              className={
                filtersOpen
                  ? "rotate"
                  : ""
              }
            />
          </button>

          <div className="audit-toolbar-note">
            <span>
              Showing
            </span>
            <strong>
              {logs.length}
            </strong>
            <span>
              events
            </span>
          </div>

          {activeFilterCount > 0 ||
            search.trim() ? (
            <button
              type="button"
              className="audit-clear-filters"
              onClick={
                clearFilters
              }
            >
              Clear all
            </button>
          ) : null}
        </section>

        {filtersOpen && (
          <section className="audit-filter-panel">
            <div className="audit-filter-group">
              <label>
                Event type
              </label>

              <select
                value={
                  eventFilter
                }
                onChange={(event) =>
                  setEventFilter(
                    event.target
                      .value as EventFilter
                  )
                }
              >
                <option value="ALL">
                  All events
                </option>

                {EVENT_ORDER.map(
                  (eventType) => (
                    <option
                      key={eventType}
                      value={
                        eventType
                      }
                    >
                      {eventLabel(
                        eventType
                      )}
                    </option>
                  )
                )}
              </select>
            </div>

            <div className="audit-filter-group">
              <label>
                Outcome
              </label>

              <select
                value={
                  outcomeFilter
                }
                onChange={(event) =>
                  setOutcomeFilter(
                    event.target
                      .value as OutcomeFilter
                  )
                }
              >
                <option value="ALL">
                  All outcomes
                </option>
                <option value="SUCCESS">
                  Success
                </option>
                <option value="BLOCKED">
                  Blocked
                </option>
                <option value="PENDING">
                  Pending
                </option>
                <option value="FAILED">
                  Failed
                </option>
                <option value="INFO">
                  Info
                </option>
              </select>
            </div>

            <div className="audit-filter-group">
              <label>
                Risk level
              </label>

              <select
                value={
                  riskFilter
                }
                onChange={(event) =>
                  setRiskFilter(
                    event.target
                      .value as RiskFilter
                  )
                }
              >
                <option value="ALL">
                  All risk levels
                </option>
                <option value="LOW">
                  Low
                </option>
                <option value="MEDIUM">
                  Medium
                </option>
                <option value="HIGH">
                  High
                </option>
                <option value="CRITICAL">
                  Critical
                </option>
              </select>
            </div>

            <div className="audit-filter-info">
              <span>
                Filters update automatically
              </span>

              <button
                type="button"
                onClick={
                  clearFilters
                }
              >
                Reset
              </button>
            </div>
          </section>
        )}

        <section className="audit-workspace">
          <div className="audit-list-panel">
            <div className="audit-list-head">
              <div>
                <div className="audit-list-heading">
                  <h2>
                    Activity stream
                  </h2>

                  <span className="audit-count-pill">
                    {pagination.total}
                  </span>
                </div>

                <p className="muted">
                  Every governance decision
                  recorded by AgentForge.
                </p>
              </div>
            </div>

            {loading ? (
              <div className="audit-empty">
                <div className="audit-loading-orb">
                  <RefreshCw
                    size={22}
                    className="audit-spin"
                  />
                </div>

                <h3>
                  Loading activity
                </h3>

                <p>
                  Pulling the latest governance
                  events...
                </p>
              </div>
            ) : logs.length === 0 ? (
              <div className="audit-empty">
                <div className="audit-empty-icon">
                  <FileSearch
                    size={28}
                  />
                </div>

                <h3>
                  No events found
                </h3>

                <p>
                  Try removing a filter or
                  execute an agent to create
                  new governance activity.
                </p>

                {(activeFilterCount > 0 ||
                  search.trim()) && (
                  <button
                    type="button"
                    onClick={
                      clearFilters
                    }
                    className="audit-empty-button"
                  >
                    Clear filters
                  </button>
                )}
              </div>
            ) : (
              <div className="audit-log-list">
                {groupedLogs.map(
                  ([dayLabel, dayLogs]) => (
                    <div
                      key={dayLabel}
                      className="audit-day-group"
                    >
                      <div className="audit-day-divider">
                        <span>
                          {dayLabel}
                        </span>
                      </div>

                      {dayLogs.map(
                        (log) => {
                          const tone =
                            eventTone(
                              log.eventType
                            );

                          const selected =
                            selectedId ===
                            log._id;

                          return (
                            <button
                              key={log._id}
                              type="button"
                              className={`audit-log-row ${
                                selected
                                  ? "selected"
                                  : ""
                              }`}
                              onClick={() =>
                                setSelectedId(
                                  log._id
                                )
                              }
                            >
                              <div
                                className={`audit-row-track audit-row-track-${tone}`}
                              >
                                <div
                                  className={`audit-event-icon audit-event-icon-${tone}`}
                                >
                                  {eventIcon(
                                    log.eventType
                                  )}
                                </div>
                              </div>

                              <div className="audit-row-content">
                                <div className="audit-row-top">
                                  <div className="audit-event-heading">
                                    <strong>
                                      {eventLabel(
                                        log.eventType
                                      )}
                                    </strong>

                                    <span className="audit-event-category">
                                      {
                                        eventGroupLabel(
                                          log.eventType
                                        )
                                      }
                                    </span>
                                  </div>

                                  <span
                                    className={`audit-outcome audit-outcome-${outcomeTone(
                                      log.outcome
                                    )}`}
                                  >
                                    {
                                      log.outcome
                                    }
                                  </span>
                                </div>

                                <p className="audit-row-action">
                                  {log.action ||
                                    log.decisionReason ||
                                    log.toolName ||
                                    log.agentName ||
                                    "AgentForge governance event"}
                                </p>

                                <div className="audit-row-meta">
                                  <span>
                                    <strong>
                                      {log.agentName ||
                                        "Unknown agent"}
                                    </strong>
                                  </span>

                                  {log.toolName && (
                                    <>
                                      <i />
                                      <span>
                                        {
                                          log.toolName
                                        }
                                      </span>
                                    </>
                                  )}

                                  {log.riskLevel && (
                                    <>
                                      <i />
                                      <span
                                        className={`audit-risk audit-risk-${riskTone(
                                          log.riskLevel
                                        )}`}
                                      >
                                        {
                                          log.riskLevel
                                        }
                                      </span>
                                    </>
                                  )}

                                  <i />

                                  <span>
                                    {formatTime(
                                      log.createdAt
                                    )}
                                  </span>
                                </div>
                              </div>

                              <div className="audit-row-arrow">
                                <ChevronRight
                                  size={16}
                                />
                              </div>
                            </button>
                          );
                        }
                      )}
                    </div>
                  )
                )}
              </div>
            )}

            <div className="audit-pagination">
              <span>
                Page{" "}
                {pagination.page}{" "}
                of{" "}
                {pagination.totalPages}
              </span>

              <div>
                <button
                  type="button"
                  onClick={() =>
                    loadLogs(
                      pagination.page -
                        1
                    )
                  }
                  disabled={
                    !pagination.hasPreviousPage ||
                    refreshing
                  }
                >
                  <ChevronLeft
                    size={16}
                  />
                </button>

                <button
                  type="button"
                  onClick={() =>
                    loadLogs(
                      pagination.page +
                        1
                    )
                  }
                  disabled={
                    !pagination.hasNextPage ||
                    refreshing
                  }
                >
                  <ChevronRight
                    size={16}
                  />
                </button>
              </div>
            </div>
          </div>

          <aside className="audit-detail-panel">
            <div className="audit-detail-head">
              <div>
                <div className="audit-detail-kicker">
                  EVENT INSPECTOR
                </div>

                <h2>
                  Governance details
                </h2>
              </div>

              {selectedLog && (
                <span
                  className={`audit-outcome audit-outcome-${outcomeTone(
                    selectedLog.outcome
                  )}`}
                >
                  {selectedLog.outcome}
                </span>
              )}
            </div>

            {detailLoading ? (
              <div className="audit-detail-loading">
                <div className="audit-loading-orb">
                  <RefreshCw
                    size={21}
                    className="audit-spin"
                  />
                </div>

                <span>
                  Loading event details...
                </span>
              </div>
            ) : !selectedLog ? (
              <div className="audit-detail-empty">
                <div className="audit-empty-icon">
                  <FileSearch
                    size={27}
                  />
                </div>

                <h3>
                  Select an event
                </h3>

                <p>
                  Choose an activity from the
                  stream to inspect the complete
                  governance record.
                </p>
              </div>
            ) : (
              <div className="audit-detail-content">
                <div className="audit-detail-hero">
                  <div
                    className={`audit-detail-event-icon audit-detail-event-icon-${eventTone(
                      selectedLog.eventType
                    )}`}
                  >
                    {eventIcon(
                      selectedLog.eventType
                    )}
                  </div>

                  <div className="audit-detail-hero-copy">
                    <div className="audit-detail-event-title">
                      <h3>
                        {eventLabel(
                          selectedLog.eventType
                        )}
                      </h3>

                      <span
                        className={`audit-risk audit-risk-${riskTone(
                          selectedLog.riskLevel
                        )}`}
                      >
                        {selectedLog.riskLevel ||
                          "UNSPECIFIED"}
                      </span>
                    </div>

                    <p>
                      {selectedLog.action ||
                        selectedLog.decisionReason ||
                        "Governance event recorded by AgentForge."}
                    </p>

                    <span className="audit-detail-time">
                      {formatDate(
                        selectedLog.createdAt
                      )}
                    </span>
                  </div>
                </div>

                <div className="audit-detail-stat-grid">
                  <div>
                    <span>
                      Event ID
                    </span>

                    <strong>
                      {shortId(
                        selectedLog._id
                      )}
                    </strong>
                  </div>

                  <div>
                    <span>
                      Outcome
                    </span>

                    <strong>
                      {selectedLog.outcome}
                    </strong>
                  </div>

                  <div>
                    <span>
                      Approval
                    </span>

                    <strong>
                      {selectedLog
                        .requiresApproval
                        ? "Required"
                        : "Not required"}
                    </strong>
                  </div>

                  <div>
                    <span>
                      Event group
                    </span>

                    <strong>
                      {eventGroupLabel(
                        selectedLog.eventType
                      )}
                    </strong>
                  </div>
                </div>

                <div className="audit-detail-section">
                  <div className="audit-section-title">
                    <div>
                      <h4>
                        Execution trace
                      </h4>

                      <p>
                        Related governance
                        events for this execution.
                      </p>
                    </div>

                    {selectedExecution && (
                      <Link
                        to={`/executions/${selectedExecution._id}`}
                        className="audit-inline-link"
                      >
                        Open execution
                        <ExternalLink
                          size={13}
                        />
                      </Link>
                    )}
                  </div>

                  {traceLoading ? (
                    <div className="audit-trace-loading">
                      <RefreshCw
                        size={15}
                        className="audit-spin"
                      />
                      Loading trace...
                    </div>
                  ) : executionTrace.length > 0 ? (
                    <div className="audit-trace">
                      {executionTrace.map(
                        (
                          traceLog,
                          index
                        ) => {
                          const tone =
                            eventTone(
                              traceLog.eventType
                            );

                          return (
                            <button
                              type="button"
                              key={traceLog._id}
                              className={`audit-trace-item ${
                                traceLog._id ===
                                selectedLog._id
                                  ? "active"
                                  : ""
                              }`}
                              onClick={() =>
                                setSelectedId(
                                  traceLog._id
                                )
                              }
                            >
                              <div
                                className={`audit-trace-dot audit-trace-dot-${tone}`}
                              >
                                {eventIcon(
                                  traceLog.eventType
                                )}
                              </div>

                              <div className="audit-trace-line">
                                {index <
                                  executionTrace.length -
                                    1 && (
                                  <span />
                                )}
                              </div>

                              <div className="audit-trace-copy">
                                <strong>
                                  {eventLabel(
                                    traceLog.eventType
                                  )}
                                </strong>

                                <span>
                                  {formatTime(
                                    traceLog.createdAt
                                  )}
                                </span>
                              </div>
                            </button>
                          );
                        }
                      )}
                    </div>
                  ) : (
                    <div className="audit-no-trace">
                      No related execution trace
                      is available for this event.
                    </div>
                  )}
                </div>

                <div className="audit-detail-section">
                  <div className="audit-section-title">
                    <div>
                      <h4>
                        Context
                      </h4>
                      <p>
                        Entities connected to this
                        governance event.
                      </p>
                    </div>
                  </div>

                  <div className="audit-context-grid">
                    <div className="audit-context-card">
                      <div className="audit-context-icon">
                        <Activity
                          size={15}
                        />
                      </div>

                      <div>
                        <span>
                          Agent
                        </span>

                        <strong>
                          {selectedLog.agentName ||
                            selectedAgent?.name ||
                            "Unknown agent"}
                        </strong>

                        <small>
                          {selectedAgent?.model ||
                            "Model unavailable"}
                        </small>
                      </div>
                    </div>

                    <div className="audit-context-card">
                      <div className="audit-context-icon">
                        <Terminal
                          size={15}
                        />
                      </div>

                      <div>
                        <span>
                          Tool
                        </span>

                        <strong>
                          {selectedLog.toolName ||
                            selectedTool?.name ||
                            "No tool"}
                        </strong>

                        <small>
                          {selectedTool?.type ||
                            "Tool context unavailable"}
                        </small>
                      </div>
                    </div>

                    <div className="audit-context-card">
                      <div className="audit-context-icon">
                        <UserRound
                          size={15}
                        />
                      </div>

                      <div>
                        <span>
                          Actor
                        </span>

                        <strong>
                          {selectedUser?.name ||
                            "System / unknown"}
                        </strong>

                        <small>
                          {selectedUser?.role ||
                            "No role recorded"}
                        </small>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="audit-detail-section">
                  <div className="audit-section-title">
                    <div>
                      <h4>
                        Governance decision
                      </h4>
                      <p>
                        Why AgentForge allowed,
                        blocked or paused this
                        action.
                      </p>
                    </div>
                  </div>

                  <div className="audit-decision-box">
                    <div
                      className={`audit-decision-icon audit-decision-icon-${eventTone(
                        selectedLog.eventType
                      )}`}
                    >
                      {selectedLog.outcome ===
                      "BLOCKED" ? (
                        <ShieldX
                          size={17}
                        />
                      ) : selectedLog
                          .outcome ===
                        "FAILED" ? (
                        <AlertTriangle
                          size={17}
                        />
                      ) : (
                        <ShieldCheck
                          size={17}
                        />
                      )}
                    </div>

                    <div>
                      <strong>
                        {selectedLog
                          .decisionReason ||
                          "No explicit decision reason recorded."}
                      </strong>

                      <span>
                        Event outcome:{" "}
                        {selectedLog.outcome}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="audit-detail-section">
                  <div className="audit-section-title">
                    <div>
                      <h4>
                        Input summary
                      </h4>
                      <p>
                        Request context captured
                        for auditability.
                      </p>
                    </div>
                  </div>

                  <div className="audit-code-box">
                    {selectedLog.inputSummary ||
                      "No input summary recorded."}
                  </div>
                </div>

                {selectedTool?.endpoint && (
                  <div className="audit-detail-section">
                    <div className="audit-section-title">
                      <div>
                        <h4>
                          Tool endpoint
                        </h4>
                        <p>
                          Target captured at decision
                          or execution time.
                        </p>
                      </div>
                    </div>

                    <div className="audit-endpoint-box">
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

                {selectedExecution && (
                  <div className="audit-detail-section">
                    <div className="audit-section-title">
                      <div>
                        <h4>
                          Execution context
                        </h4>
                        <p>
                          Source execution associated
                          with this event.
                        </p>
                      </div>

                      <Link
                        to={`/executions/${selectedExecution._id}`}
                        className="audit-inline-link"
                      >
                        View
                        <ExternalLink
                          size={13}
                        />
                      </Link>
                    </div>

                    <div className="audit-execution-box">
                      <div>
                        <span>
                          Execution ID
                        </span>

                        <strong>
                          {shortId(
                            selectedExecution._id
                          )}
                        </strong>
                      </div>

                      <div>
                        <span>
                          Status
                        </span>

                        <strong>
                          {
                            selectedExecution.status
                          }
                        </strong>
                      </div>

                      {selectedExecution.input && (
                        <div className="full">
                          <span>
                            Original input
                          </span>

                          <p>
                            {
                              selectedExecution.input
                            }
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {selectedLog.metadata && (
                  <details className="audit-metadata-panel">
                    <summary>
                      <span>
                        Raw metadata
                      </span>
                      <ChevronDown
                        size={15}
                      />
                    </summary>

                    <pre>
                      {JSON.stringify(
                        selectedLog.metadata,
                        null,
                        2
                      )}
                    </pre>
                  </details>
                )}
              </div>
            )}
          </aside>
        </section>
      </main>
    </div>
  );
}
