import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import {
  Activity,
  AlertTriangle,
  Check,
  ChevronRight,
  CircleHelp,
  Database,
  Edit3,
  ExternalLink,
  Globe2,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  Save,
  Search,
  Settings2,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Wrench,
  X,
  Zap,
} from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import "./Tools.css";

const API = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

type RiskLevel = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
type ToolStatus = "ACTIVE" | "DISABLED";
type ToolType = "API" | "DATABASE" | "FUNCTION" | "WEBHOOK";
type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
type PolicyDecision = "ALLOW" | "REQUIRE_APPROVAL" | "BLOCK";

type Tool = {
  _id: string;
  name: string;
  description?: string;
  type: ToolType;
  endpoint: string;
  method: HttpMethod;
  status: ToolStatus;
  requiresApproval: boolean;
  riskLevel: RiskLevel;
};

type PolicyDraft = {
  riskLevel: RiskLevel;
  requiresApproval: boolean;
};

type ToolForm = {
  name: string;
  description: string;
  type: ToolType;
  endpoint: string;
  method: HttpMethod;
};

const riskInfo: Record<RiskLevel, { label: string; description: string }> = {
  LOW: {
    label: "Low",
    description: "Read-only or low-impact capability.",
  },
  MEDIUM: {
    label: "Medium",
    description: "Can affect data or perform meaningful actions.",
  },
  HIGH: {
    label: "High",
    description: "Sensitive capability. Human review is required.",
  },
  CRITICAL: {
    label: "Critical",
    description: "Highest-risk capability. Human review is required.",
  },
};

function getDecision(
  tool: Pick<Tool, "status" | "riskLevel" | "requiresApproval">
): PolicyDecision {
  if (tool.status !== "ACTIVE") return "BLOCK";
  if (tool.riskLevel === "HIGH" || tool.riskLevel === "CRITICAL") {
    return "REQUIRE_APPROVAL";
  }
  if (tool.requiresApproval) return "REQUIRE_APPROVAL";
  return "ALLOW";
}

function decisionMeta(decision: PolicyDecision) {
  if (decision === "BLOCK") {
    return {
      label: "Blocked",
      text: "This tool cannot run while it is disabled.",
    };
  }
  if (decision === "REQUIRE_APPROVAL") {
    return {
      label: "Human approval",
      text: "The agent must pause and wait for a reviewer before the tool runs.",
    };
  }
  return {
    label: "Allowed",
    text: "The tool can run immediately when selected by an agent.",
  };
}

function riskClass(risk: RiskLevel) {
  return risk.toLowerCase();
}

function toolTypeIcon(type: ToolType) {
  if (type === "API") return <Globe2 size={17} />;
  if (type === "DATABASE") return <Database size={17} />;
  if (type === "WEBHOOK") return <Zap size={17} />;
  return <Wrench size={17} />;
}

function shortEndpoint(endpoint: string) {
  if (!endpoint) return "No endpoint configured";
  if (endpoint.length <= 74) return endpoint;
  return `${endpoint.slice(0, 71)}...`;
}

export default function Tools() {
  const { token, user, logout } = useAuth();
  const [tools, setTools] = useState<Tool[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, PolicyDraft>>({});
  const [createForm, setCreateForm] = useState<ToolForm>({
    name: "",
    description: "",
    type: "API",
    endpoint: "",
    method: "GET",
  });
  const [createRisk, setCreateRisk] = useState<RiskLevel>("LOW");
  const [createApproval, setCreateApproval] = useState(false);
  const settingsRef = useRef<HTMLDivElement | null>(null);

  const [editForm, setEditForm] = useState<ToolForm>({
    name: "",
    description: "",
    type: "API",
    endpoint: "",
    method: "GET",
  });

  const isAdmin = user?.role === "OWNER" || user?.role === "ADMIN";

  async function loadTools(showSpinner = true) {
    if (!token) return;

    try {
      if (showSpinner) setLoading(true);
      setRefreshing(true);
      setError("");

      const response = await axios.get(`${API}/tools`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      const data = (response.data.data ?? []) as Tool[];
      setTools(data);

      setDrafts(
        Object.fromEntries(
          data.map((tool) => [
            tool._id,
            {
              riskLevel: tool.riskLevel,
              requiresApproval: tool.requiresApproval,
            },
          ])
        )
      );

      setSelectedId((current) => {
        if (current && data.some((tool) => tool._id === current)) return current;
        return data[0]?._id ?? null;
      });
    } catch (err: any) {
      console.error("Failed to load tools:", err);
      setError(err.response?.data?.message || "Failed to load tools.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    if (token) loadTools(true);
  }, [token]);

  const filteredTools = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return tools;
    return tools.filter((tool) =>
      [tool.name, tool.description, tool.type, tool.method, tool.riskLevel]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(q))
    );
  }, [tools, search]);

  const selectedTool = useMemo(
    () => tools.find((tool) => tool._id === selectedId) ?? null,
    [tools, selectedId]
  );

  const selectedDraft = selectedTool
    ? drafts[selectedTool._id] ?? {
        riskLevel: selectedTool.riskLevel,
        requiresApproval: selectedTool.requiresApproval,
      }
    : null;

  const selectedDecision = selectedTool
    ? getDecision({
        status: selectedTool.status,
        riskLevel: selectedDraft?.riskLevel ?? selectedTool.riskLevel,
        requiresApproval:
          selectedDraft?.requiresApproval ?? selectedTool.requiresApproval,
      })
    : null;

  const policyChanged =
    !!selectedTool &&
    !!selectedDraft &&
    (selectedDraft.riskLevel !== selectedTool.riskLevel ||
      selectedDraft.requiresApproval !== selectedTool.requiresApproval);

  const stats = useMemo(
    () => ({
      total: tools.length,
      active: tools.filter((tool) => tool.status === "ACTIVE").length,
      approval: tools.filter((tool) => getDecision(tool) === "REQUIRE_APPROVAL").length,
      disabled: tools.filter((tool) => tool.status === "DISABLED").length,
    }),
    [tools]
  );

  function selectTool(tool: Tool) {
    setSelectedId(tool._id);
    setEditing(false);
    setError("");
    setSuccess("");

    window.requestAnimationFrame(() => {
      window.setTimeout(() => {
        settingsRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      }, 40);
    });
  }

  function startEdit(tool: Tool) {
    setEditForm({
      name: tool.name,
      description: tool.description || "",
      type: tool.type,
      endpoint: tool.endpoint || "",
      method: tool.method,
    });
    setEditing(true);
    setError("");
    setSuccess("");
  }

  function resetCreate() {
    setCreateForm({
      name: "",
      description: "",
      type: "API",
      endpoint: "",
      method: "GET",
    });
    setCreateRisk("LOW");
    setCreateApproval(false);
  }

  async function createTool(event: FormEvent) {
    event.preventDefault();
    if (!token) return;
    if (!createForm.name.trim()) {
      setError("Tool name is required.");
      return;
    }
    if (createForm.type === "API" && !createForm.endpoint.trim()) {
      setError("API tools require an endpoint.");
      return;
    }

    try {
      setSaving(true);
      setError("");
      setSuccess("");

      await axios.post(
        `${API}/tools`,
        {
          name: createForm.name.trim(),
          description: createForm.description.trim(),
          type: createForm.type,
          endpoint: createForm.endpoint.trim(),
          method: createForm.method,
          riskLevel: createRisk,
          requiresApproval: createApproval,
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      resetCreate();
      setShowCreate(false);
      setSuccess("Tool created successfully.");
      await loadTools(false);
    } catch (err: any) {
      console.error("Failed to create tool:", err);
      setError(err.response?.data?.message || "Failed to create tool.");
    } finally {
      setSaving(false);
    }
  }

  function updateDraft<K extends keyof PolicyDraft>(key: K, value: PolicyDraft[K]) {
    if (!selectedTool) return;
    setDrafts((current) => ({
      ...current,
      [selectedTool._id]: {
        ...(current[selectedTool._id] ?? {
          riskLevel: selectedTool.riskLevel,
          requiresApproval: selectedTool.requiresApproval,
        }),
        [key]: value,
      },
    }));
    setSuccess("");
    setError("");
  }

  async function savePolicy() {
    if (!token || !selectedTool || !selectedDraft) return;

    try {
      setSavingPolicy(true);
      setError("");
      setSuccess("");

      await axios.put(
        `${API}/tools/${selectedTool._id}`,
        {
          riskLevel: selectedDraft.riskLevel,
          requiresApproval: selectedDraft.requiresApproval,
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      setSuccess(`${selectedTool.name} security policy saved.`);
      await loadTools(false);
    } catch (err: any) {
      console.error("Failed to save policy:", err);
      setError(err.response?.data?.message || "Failed to save security policy.");
    } finally {
      setSavingPolicy(false);
    }
  }

  async function saveDetails() {
    if (!token || !selectedTool) return;
    if (!editForm.name.trim()) {
      setError("Tool name is required.");
      return;
    }
    if (editForm.type === "API" && !editForm.endpoint.trim()) {
      setError("API tools require an endpoint.");
      return;
    }

    try {
      setSaving(true);
      setError("");
      setSuccess("");

      await axios.put(
        `${API}/tools/${selectedTool._id}`,
        {
          name: editForm.name.trim(),
          description: editForm.description.trim(),
          type: editForm.type,
          endpoint: editForm.endpoint.trim(),
          method: editForm.method,
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      setEditing(false);
      setSuccess(`${selectedTool.name} details saved.`);
      await loadTools(false);
    } catch (err: any) {
      console.error("Failed to save details:", err);
      setError(err.response?.data?.message || "Failed to save tool details.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus() {
    if (!token || !selectedTool) return;
    const next = selectedTool.status === "ACTIVE" ? "DISABLED" : "ACTIVE";

    try {
      setSaving(true);
      setError("");
      setSuccess("");
      await axios.put(
        `${API}/tools/${selectedTool._id}`,
        { status: next },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setSuccess(`${selectedTool.name} is now ${next.toLowerCase()}.`);
      await loadTools(false);
    } catch (err: any) {
      console.error("Failed to update status:", err);
      setError(err.response?.data?.message || "Failed to update tool status.");
    } finally {
      setSaving(false);
    }
  }

  async function deleteSelected() {
    if (!token || !selectedTool) return;
    const ok = window.confirm(`Delete "${selectedTool.name}"? This cannot be undone.`);
    if (!ok) return;

    try {
      setDeleting(true);
      setError("");
      setSuccess("");
      await axios.delete(`${API}/tools/${selectedTool._id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setSuccess(`${selectedTool.name} deleted.`);
      setSelectedId(null);
      await loadTools(false);
    } catch (err: any) {
      console.error("Failed to delete tool:", err);
      setError(err.response?.data?.message || "Failed to delete tool.");
    } finally {
      setDeleting(false);
    }
  }

  const createDecision = getDecision({
    status: "ACTIVE",
    riskLevel: createRisk,
    requiresApproval: createApproval,
  });

  const createDecisionMeta = decisionMeta(createDecision);

  return (
    <div className="tools-page">
      <aside className="tools-sidebar">
        <div className="tools-brand">
          <div className="tools-brand-icon"><Zap size={17} /></div>
          <div>
            <strong>AgentForge</strong>
            <span>AI platform</span>
          </div>
        </div>

        <div className="tools-nav-title">WORKSPACE</div>
        <nav className="tools-nav">
          <Link to="/">Dashboard</Link>
          <Link to="/agents">Agents</Link>
          <Link className="active" to="/tools">Tools</Link>
          <Link to="/workflows">Workflows</Link>
          <Link to="/knowledge">Knowledge</Link>
          <Link to="/executions">Executions</Link>
          <Link to="/approvals">Approvals</Link>
          <Link to="/audit-logs">Audit Logs</Link>
          <Link to="/evaluations">Evaluations</Link>
          <Link to="/settings">Settings</Link>
        </nav>

        <div className="tools-sidebar-footer">
          <div className="tools-user-chip">
            <div className="tools-avatar">{user?.name?.charAt(0)?.toUpperCase() || "U"}</div>
            <div className="tools-user-copy">
              <strong>{user?.name || "User"}</strong>
              <span>{user?.role || "OWNER"}</span>
            </div>
          </div>
          <button className="tools-logout" onClick={logout}>Sign out</button>
        </div>
      </aside>

      <main className="tools-main">
        <header className="tools-topbar">
          <div>
            <div className="tools-breadcrumb">CAPABILITIES / TOOLS</div>
            <h1>Tools</h1>
            <p>Manage what your agents can call and define exactly when a human must approve a tool action.</p>
          </div>
          <div className="tools-topbar-actions">
            <button className="tools-btn secondary" onClick={() => loadTools(true)} disabled={refreshing}>
              <RefreshCw size={15} className={refreshing ? "tools-spin" : ""} />
              Refresh
            </button>
            <button className="tools-btn primary" onClick={() => { resetCreate(); setShowCreate(true); setError(""); setSuccess(""); }}>
              <Plus size={15} />
              Add tool
            </button>
          </div>
        </header>

        {error && (
          <div className="tools-alert error">
            <AlertTriangle size={16} />
            <span>{error}</span>
            <button onClick={() => setError("")} aria-label="Close error"><X size={14} /></button>
          </div>
        )}
        {success && (
          <div className="tools-alert success">
            <Check size={16} />
            <span>{success}</span>
            <button onClick={() => setSuccess("")} aria-label="Close message"><X size={14} /></button>
          </div>
        )}

        <section className="tools-stats">
          <div className="tools-stat">
            <span className="tools-stat-label">Total tools</span>
            <strong>{stats.total}</strong>
            <span className="tools-stat-note">Registered capabilities</span>
          </div>
          <div className="tools-stat">
            <span className="tools-stat-label">Active</span>
            <strong>{stats.active}</strong>
            <span className="tools-stat-note">Available to agents</span>
          </div>
          <div className="tools-stat warning">
            <span className="tools-stat-label">Approval required</span>
            <strong>{stats.approval}</strong>
            <span className="tools-stat-note">Human review before execution</span>
          </div>
          <div className="tools-stat danger">
            <span className="tools-stat-label">Disabled</span>
            <strong>{stats.disabled}</strong>
            <span className="tools-stat-note">Blocked from execution</span>
          </div>
        </section>

        <section className="tools-workspace">
          <div className="tools-registry">
            <div className="tools-registry-header">
              <div>
                <div className="tools-section-label">TOOL REGISTRY</div>
                <h2>Available capabilities</h2>
                <p>{tools.length} configured tool{tools.length === 1 ? "" : "s"}</p>
              </div>
              <div className="tools-search">
                <Search size={15} />
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search tools..."
                />
              </div>
            </div>

            {loading ? (
              <div className="tools-empty-state">
                <RefreshCw size={22} className="tools-spin" />
                <strong>Loading tools</strong>
                <span>Reading the current tool registry.</span>
              </div>
            ) : filteredTools.length === 0 ? (
              <div className="tools-empty-state">
                <div className="tools-empty-icon"><Wrench size={23} /></div>
                <strong>{search ? "No matching tools" : "No tools yet"}</strong>
                <span>{search ? "Try another search term." : "Add your first tool to give an agent an external capability."}</span>
                {!search && (
                  <button className="tools-btn primary" onClick={() => setShowCreate(true)}><Plus size={15} />Add tool</button>
                )}
              </div>
            ) : (
              <div className="tools-list">
                {filteredTools.map((tool) => {
                  const decision = getDecision(tool);
                  const active = tool._id === selectedId;
                  return (
                    <button
                      type="button"
                      key={tool._id}
                      className={`tools-list-item ${active ? "selected" : ""}`}
                      onClick={() => selectTool(tool)}
                    >
                      <div className={`tools-tool-icon ${riskClass(tool.riskLevel)}`}>
                        {toolTypeIcon(tool.type)}
                      </div>
                      <div className="tools-list-content">
                        <div className="tools-list-title">
                          <strong>{tool.name}</strong>
                          <span className={`tools-status ${tool.status.toLowerCase()}`}>
                            <span className="tools-status-dot" />
                            {tool.status === "ACTIVE" ? "Active" : "Disabled"}
                          </span>
                        </div>
                        <div className="tools-list-meta">
                          <span>{tool.type}</span>
                          <span>•</span>
                          <span>{tool.method}</span>
                          <span>•</span>
                          <span>{riskInfo[tool.riskLevel].label} risk</span>
                        </div>
                        <p>{tool.description || "No description provided."}</p>
                        <div className="tools-list-footer">
                          <span className={`tools-policy-badge ${decision.toLowerCase()}`}>
                            {decision === "ALLOW" && <ShieldCheck size={13} />}
                            {decision === "REQUIRE_APPROVAL" && <ShieldAlert size={13} />}
                            {decision === "BLOCK" && <Lock size={13} />}
                            {decisionMeta(decision).label}
                          </span>
                          <span className="tools-open-settings">
                            <Settings2 size={13} />
                            Open settings
                            <ChevronRight size={14} />
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="tools-inspector" ref={settingsRef}>
            {!selectedTool ? (
              <div className="tools-inspector-empty">
                <div className="tools-empty-icon"><Shield size={24} /></div>
                <h3>Select a tool</h3>
                <p>Choose a capability from the registry to view and change its security policy.</p>
              </div>
            ) : (
              <>
                <div className="tools-inspector-header">
                  <div>
                    <div className="tools-section-label">SELECTED TOOL / SETTINGS</div>
                    <h2>{selectedTool.name}</h2>
                    <p className="tools-settings-helper">You are editing this tool. Changes below affect how AgentForge governs its execution.</p>
                    <div className="tools-inspector-subline">
                      <span className={`tools-status ${selectedTool.status.toLowerCase()}`}>
                        <span className="tools-status-dot" />
                        {selectedTool.status === "ACTIVE" ? "Active" : "Disabled"}
                      </span>
                      <span>{selectedTool.type}</span>
                      <span>•</span>
                      <span>{selectedTool.method}</span>
                    </div>
                  </div>
                  <div className="tools-header-icon-box">{toolTypeIcon(selectedTool.type)}</div>
                </div>

                <div className={`tools-decision-card ${selectedDecision?.toLowerCase()}`}>
                  <div className="tools-decision-icon">
                    {selectedDecision === "ALLOW" && <ShieldCheck size={19} />}
                    {selectedDecision === "REQUIRE_APPROVAL" && <ShieldAlert size={19} />}
                    {selectedDecision === "BLOCK" && <Lock size={19} />}
                  </div>
                  <div>
                    <span>Current execution rule</span>
                    <strong>{selectedDecision ? decisionMeta(selectedDecision).label : "—"}</strong>
                    <p>{selectedDecision ? decisionMeta(selectedDecision).text : "—"}</p>
                  </div>
                </div>

                <div className="tools-section-card">
                  <div className="tools-card-heading">
                    <div>
                      <h3>Security policy</h3>
                      <p>These settings control the governance decision before this tool runs.</p>
                    </div>
                    {policyChanged && <span className="tools-unsaved">Unsaved changes</span>}
                  </div>

                  <div className="tools-policy-row">
                    <div className="tools-policy-copy">
                      <strong>Risk level</strong>
                      <span>{selectedDraft ? riskInfo[selectedDraft.riskLevel].description : ""}</span>
                    </div>
                    <div className="tools-risk-options">
                      {(["LOW", "MEDIUM", "HIGH", "CRITICAL"] as RiskLevel[]).map((risk) => (
                        <button
                          type="button"
                          key={risk}
                          className={`tools-risk-option ${riskClass(risk)} ${selectedDraft?.riskLevel === risk ? "selected" : ""}`}
                          onClick={() => updateDraft("riskLevel", risk)}
                        >
                          <span>{riskInfo[risk].label}</span>
                          {selectedDraft?.riskLevel === risk && <Check size={14} />}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="tools-divider" />

                  <div className="tools-policy-row toggle-row">
                    <div className="tools-policy-copy">
                      <strong>Require human approval</strong>
                      <span>Pause execution and create an approval request before the tool is allowed to run.</span>
                    </div>
                    <button
                      type="button"
                      className={`tools-switch ${selectedDraft?.requiresApproval ? "on" : ""}`}
                      aria-pressed={selectedDraft?.requiresApproval}
                      onClick={() => updateDraft("requiresApproval", !selectedDraft?.requiresApproval)}
                    >
                      <span className="tools-switch-knob" />
                      <span>{selectedDraft?.requiresApproval ? "Required" : "Not required"}</span>
                    </button>
                  </div>

                  <div className="tools-policy-note">
                    <CircleHelp size={15} />
                    <span>High and Critical risk automatically require human approval in the runtime governance engine.</span>
                  </div>

                  <button className="tools-save-policy" onClick={savePolicy} disabled={!policyChanged || savingPolicy}>
                    {savingPolicy ? <RefreshCw size={15} className="tools-spin" /> : <Save size={15} />}
                    {savingPolicy ? "Saving policy..." : policyChanged ? "Save security policy" : "Policy is saved"}
                  </button>
                </div>

                <div className="tools-section-card">
                  <div className="tools-card-heading">
                    <div>
                      <h3>Tool details</h3>
                      <p>Connection information used when the tool is executed.</p>
                    </div>
                    {!editing && (
                      <button className="tools-text-btn" onClick={() => startEdit(selectedTool)}>
                        <Edit3 size={14} /> Edit
                      </button>
                    )}
                  </div>

                  {editing ? (
                    <div className="tools-edit-form">
                      <label>
                        Name
                        <input value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} />
                      </label>
                      <label>
                        Description
                        <textarea value={editForm.description} onChange={(e) => setEditForm({ ...editForm, description: e.target.value })} rows={3} />
                      </label>
                      <div className="tools-form-grid">
                        <label>
                          Type
                          <select value={editForm.type} onChange={(e) => setEditForm({ ...editForm, type: e.target.value as ToolType })}>
                            <option value="API">API</option>
                            <option value="DATABASE">Database</option>
                            <option value="FUNCTION">Function</option>
                            <option value="WEBHOOK">Webhook</option>
                          </select>
                        </label>
                        <label>
                          Method
                          <select value={editForm.method} onChange={(e) => setEditForm({ ...editForm, method: e.target.value as HttpMethod })}>
                            <option value="GET">GET</option>
                            <option value="POST">POST</option>
                            <option value="PUT">PUT</option>
                            <option value="PATCH">PATCH</option>
                            <option value="DELETE">DELETE</option>
                          </select>
                        </label>
                      </div>
                      <label>
                        Endpoint
                        <input value={editForm.endpoint} onChange={(e) => setEditForm({ ...editForm, endpoint: e.target.value })} placeholder="https://example.com/api" />
                      </label>
                      <div className="tools-edit-actions">
                        <button className="tools-btn secondary" onClick={() => setEditing(false)} disabled={saving}>Cancel</button>
                        <button className="tools-btn primary" onClick={saveDetails} disabled={saving}>
                          {saving ? <RefreshCw size={15} className="tools-spin" /> : <Save size={15} />}
                          Save details
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="tools-details-grid">
                      <div className="tools-detail">
                        <span>Type</span>
                        <strong>{selectedTool.type}</strong>
                      </div>
                      <div className="tools-detail">
                        <span>Method</span>
                        <strong>{selectedTool.method}</strong>
                      </div>
                      <div className="tools-detail full">
                        <span>Endpoint</span>
                        <strong className="mono">{selectedTool.endpoint || "No endpoint configured"}</strong>
                        {selectedTool.endpoint && <a href={selectedTool.endpoint.replace("{city}", "Delhi")} target="_blank" rel="noreferrer"><ExternalLink size={14} /></a>}
                      </div>
                      <div className="tools-detail full">
                        <span>Description</span>
                        <strong>{selectedTool.description || "No description provided."}</strong>
                      </div>
                    </div>
                  )}
                </div>

                <div className="tools-danger-card">
                  <div>
                    <strong>Tool availability</strong>
                    <span>{selectedTool.status === "ACTIVE" ? "Disable this tool to block all future executions." : "Re-enable this tool to allow governed execution again."}</span>
                  </div>
                  <div className="tools-danger-actions">
                    <button className="tools-btn secondary" onClick={toggleStatus} disabled={saving}>
                      {selectedTool.status === "ACTIVE" ? <Lock size={14} /> : <ShieldCheck size={14} />}
                      {selectedTool.status === "ACTIVE" ? "Disable tool" : "Enable tool"}
                    </button>
                    {isAdmin && (
                      <button className="tools-btn danger" onClick={deleteSelected} disabled={deleting}>
                        {deleting ? <RefreshCw size={14} className="tools-spin" /> : <Trash2 size={14} />}
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </section>
      </main>

      {showCreate && (
        <div className="tools-modal-backdrop" onMouseDown={() => !saving && setShowCreate(false)}>
          <div className="tools-modal" onMouseDown={(event) => event.stopPropagation()}>
            <div className="tools-modal-header">
              <div>
                <div className="tools-section-label">NEW CAPABILITY</div>
                <h2>Add a tool</h2>
                <p>Create the connection first, then define its initial security policy.</p>
              </div>
              <button className="tools-icon-btn" onClick={() => !saving && setShowCreate(false)} aria-label="Close"><X size={17} /></button>
            </div>

            <form onSubmit={createTool} className="tools-create-form">
              <label>
                Tool name
                <input value={createForm.name} onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })} placeholder="e.g. Weather API" autoFocus />
              </label>
              <label>
                Description
                <textarea value={createForm.description} onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })} rows={3} placeholder="What can this tool do?" />
              </label>
              <div className="tools-form-grid">
                <label>
                  Type
                  <select value={createForm.type} onChange={(e) => setCreateForm({ ...createForm, type: e.target.value as ToolType })}>
                    <option value="API">API</option>
                    <option value="DATABASE">Database</option>
                    <option value="FUNCTION">Function</option>
                    <option value="WEBHOOK">Webhook</option>
                  </select>
                </label>
                <label>
                  Method
                  <select value={createForm.method} onChange={(e) => setCreateForm({ ...createForm, method: e.target.value as HttpMethod })}>
                    <option value="GET">GET</option>
                    <option value="POST">POST</option>
                    <option value="PUT">PUT</option>
                    <option value="PATCH">PATCH</option>
                    <option value="DELETE">DELETE</option>
                  </select>
                </label>
              </div>
              <label>
                Endpoint
                <input value={createForm.endpoint} onChange={(e) => setCreateForm({ ...createForm, endpoint: e.target.value })} placeholder="https://example.com/api" />
                <span className="tools-helper">For city-based weather endpoints you can use <code>{"{city}"}</code> as a placeholder.</span>
              </label>

              <div className="tools-create-policy">
                <div className="tools-create-policy-header">
                  <div>
                    <strong>Initial security policy</strong>
                    <span>Set the default runtime behaviour when this tool is created.</span>
                  </div>
                  <span className={`tools-policy-badge ${createDecision.toLowerCase()}`}>
                    {createDecision === "ALLOW" ? <ShieldCheck size={13} /> : <ShieldAlert size={13} />}
                    {createDecisionMeta.label}
                  </span>
                </div>
                <div className="tools-risk-options create">
                  {(["LOW", "MEDIUM", "HIGH", "CRITICAL"] as RiskLevel[]).map((risk) => (
                    <button type="button" key={risk} className={`tools-risk-option ${riskClass(risk)} ${createRisk === risk ? "selected" : ""}`} onClick={() => setCreateRisk(risk)}>
                      <span>{riskInfo[risk].label}</span>
                      {createRisk === risk && <Check size={14} />}
                    </button>
                  ))}
                </div>
                <button type="button" className={`tools-switch create-switch ${createApproval ? "on" : ""}`} aria-pressed={createApproval} onClick={() => setCreateApproval((value) => !value)}>
                  <span className="tools-switch-knob" />
                  <span>{createApproval ? "Human approval required" : "Human approval not required"}</span>
                </button>
                <p className="tools-policy-note create-note"><KeyRound size={14} /> High and Critical automatically require approval.</p>
              </div>

              <div className="tools-modal-actions">
                <button type="button" className="tools-btn secondary" onClick={() => !saving && setShowCreate(false)}>Cancel</button>
                <button type="submit" className="tools-btn primary" disabled={saving}>
                  {saving ? <RefreshCw size={15} className="tools-spin" /> : <Plus size={15} />}
                  {saving ? "Creating..." : "Create tool"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
