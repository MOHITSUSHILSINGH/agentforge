import { useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import { Link } from "react-router-dom";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  Clock3,
  GitBranch,
  GripVertical,
  Layers3,
  Pause,
  Play,
  Plus,
  Save,
  Settings2,
  Sparkles,
  Trash2,
  Workflow as WorkflowIcon,
  X,
  Zap,
} from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import "./workflows.css";

const API = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

type Agent = {
  _id: string;
  name: string;
  description?: string;
  status: string;
  model?: string;
  riskLevel?: string;
};

type Tool = {
  _id: string;
  name: string;
  type?: string;
  status?: string;
  riskLevel?: string;
  requiresApproval?: boolean;
};

type Step = {
  _id?: string;
  name: string;
  agentId: string;
  toolId?: string;
  inputTemplate?: string;
  continueOnError: boolean;
};

type WorkflowRecord = {
  _id: string;
  name: string;
  description: string;
  status: "DRAFT" | "ACTIVE" | "PAUSED";
  triggerType: "MANUAL" | "SCHEDULED" | "EVENT";
  steps: Step[];
  updatedAt?: string;
};

const triggerCopy = {
  MANUAL: { label: "Manual", description: "Run this workflow when you choose to." },
  SCHEDULED: { label: "Scheduled", description: "Designed for a future scheduler/cron trigger." },
  EVENT: { label: "Event", description: "Designed to start from an application event." },
};

const emptyStep = (agentId = ""): Step => ({
  name: "New workflow step",
  agentId,
  toolId: "",
  inputTemplate: "",
  continueOnError: false,
});

export default function Workflows() {
  const { token, user, logout } = useAuth();
  const [workflows, setWorkflows] = useState<WorkflowRecord[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [tools, setTools] = useState<Tool[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const settingsRef = useRef<HTMLDivElement | null>(null);

  const [form, setForm] = useState({
    name: "",
    description: "",
    status: "DRAFT" as WorkflowRecord["status"],
    triggerType: "MANUAL" as WorkflowRecord["triggerType"],
    steps: [] as Step[],
  });

  const authHeaders = useMemo(() => ({ Authorization: `Bearer ${token}` }), [token]);

  const filteredWorkflows = useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle) return workflows;
    return workflows.filter((item) =>
      [item.name, item.description, item.status, item.triggerType].some((value) =>
        String(value).toLowerCase().includes(needle)
      )
    );
  }, [workflows, search]);

  async function loadAll() {
    if (!token) return;
    setLoading(true);
    try {
      const [workflowRes, agentRes, toolRes] = await Promise.all([
        axios.get(`${API}/workflows`, { headers: authHeaders }),
        axios.get(`${API}/agents`, { headers: authHeaders }),
        axios.get(`${API}/tools`, { headers: authHeaders }),
      ]);

      const workflowData = workflowRes.data?.data ?? [];
      setWorkflows(workflowData);
      setAgents(agentRes.data?.data ?? []);
      setTools(toolRes.data?.data ?? []);

      if (selectedId) {
        const found = workflowData.find((item: WorkflowRecord) => item._id === selectedId);
        if (found) loadIntoEditor(found);
      }
    } catch (error) {
      console.error("Failed to load workflow data:", error);
      setNotice("Could not load workflow data. Make sure the workflow API is running.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, [token]);

  function scrollToSettings() {
    window.setTimeout(() => settingsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 40);
  }

  function loadIntoEditor(workflow: WorkflowRecord) {
    setSelectedId(workflow._id);
    setNotice("");
    setForm({
      name: workflow.name,
      description: workflow.description ?? "",
      status: workflow.status,
      triggerType: workflow.triggerType,
      steps: (workflow.steps ?? []).map((step, index) => ({
        _id: step._id,
        name: step.name || `Step ${index + 1}`,
        agentId: typeof step.agentId === "string" ? step.agentId : "",
        toolId: typeof step.toolId === "string" ? step.toolId : "",
        inputTemplate: step.inputTemplate ?? "",
        continueOnError: Boolean(step.continueOnError),
      })),
    });
    scrollToSettings();
  }

  function startNewWorkflow() {
    setSelectedId(null);
    setForm({
      name: "New workflow",
      description: "",
      status: "DRAFT",
      triggerType: "MANUAL",
      steps: [emptyStep(agents[0]?._id ?? "")],
    });
    setNotice("");
    scrollToSettings();
  }

  function addStep() {
    setForm((current) => ({
      ...current,
      steps: [...current.steps, emptyStep(agents[0]?._id ?? "")],
    }));
  }

  function removeStep(index: number) {
    setForm((current) => ({
      ...current,
      steps: current.steps.filter((_, stepIndex) => stepIndex !== index),
    }));
  }

  function moveStep(index: number, direction: -1 | 1) {
    setForm((current) => {
      const nextIndex = index + direction;
      if (nextIndex < 0 || nextIndex >= current.steps.length) return current;
      const next = [...current.steps];
      [next[index], next[nextIndex]] = [next[nextIndex], next[index]];
      return { ...current, steps: next };
    });
  }

  async function saveWorkflow() {
    if (!token) return;
    if (!form.name.trim()) {
      setNotice("Give the workflow a name before saving.");
      return;
    }
    if (form.steps.some((step) => !step.agentId)) {
      setNotice("Each workflow step needs an agent.");
      return;
    }

    setSaving(true);
    setNotice("");
    try {
      const payload = {
        name: form.name.trim(),
        description: form.description,
        status: form.status,
        triggerType: form.triggerType,
        steps: form.steps.map((step) => ({
          name: step.name.trim() || "Workflow step",
          agentId: step.agentId,
          toolId: step.toolId || undefined,
          inputTemplate: step.inputTemplate ?? "",
          continueOnError: step.continueOnError,
        })),
      };

      if (selectedId) {
        await axios.put(`${API}/workflows/${selectedId}`, payload, { headers: authHeaders });
        setNotice("Workflow saved successfully.");
      } else {
        const response = await axios.post(`${API}/workflows`, payload, { headers: authHeaders });
        const created = response.data?.data as WorkflowRecord;
        setSelectedId(created._id);
        setNotice("Workflow created successfully.");
      }

      await loadAll();
    } catch (error) {
      console.error("Failed to save workflow:", error);
      setNotice("Could not save the workflow.");
    } finally {
      setSaving(false);
    }
  }

  async function deleteSelected() {
    if (!selectedId || !token) return;
    if (!window.confirm("Delete this workflow? This cannot be undone.")) return;

    try {
      await axios.delete(`${API}/workflows/${selectedId}`, { headers: authHeaders });
      setSelectedId(null);
      setForm({ name: "", description: "", status: "DRAFT", triggerType: "MANUAL", steps: [] });
      setNotice("Workflow deleted.");
      await loadAll();
    } catch (error) {
      console.error("Failed to delete workflow:", error);
      setNotice("Could not delete the workflow.");
    }
  }

  const activeCount = workflows.filter((item) => item.status === "ACTIVE").length;
  const stepCount = workflows.reduce((sum, item) => sum + item.steps.length, 0);

  return (
    <div className="wf-page">
      <aside className="wf-sidebar">
        <div className="wf-brand">⚡ AgentForge</div>
        <nav className="wf-nav">
          <Link to="/">Dashboard</Link>
          <Link to="/agents">Agents</Link>
          <Link to="/tools">Tools</Link>
          <Link className="active" to="/workflows">Workflows</Link>
          <Link to="/knowledge">Knowledge</Link>
          <Link to="/executions">Executions</Link>
          <Link to="/approvals">Approvals</Link>
          <Link to="/audit-logs">Audit Logs</Link>
          <Link to="/evaluations">Evaluations</Link>
          <Link to="/settings">Settings</Link>
        </nav>
        <div className="wf-user">
          <strong>{user?.name}</strong>
          <span>{user?.email}</span>
          <span>{user?.role}</span>
          <button onClick={logout}>Logout</button>
        </div>
      </aside>

      <main className="wf-main">
        <header className="wf-header">
          <div>
            <div className="wf-eyebrow"><WorkflowIcon size={14} /> ORCHESTRATION</div>
            <h1>Workflows</h1>
            <p>Chain agents and tools into a repeatable execution flow.</p>
          </div>
          <div className="wf-header-actions">
            <button className="wf-button secondary" onClick={loadAll}>Refresh</button>
            <button className="wf-button primary" onClick={startNewWorkflow}><Plus size={16} /> Create workflow</button>
          </div>
        </header>

        <section className="wf-stats">
          <div><Layers3 /><span>Total workflows</span><strong>{workflows.length}</strong></div>
          <div><Play /><span>Active</span><strong>{activeCount}</strong></div>
          <div><GitBranch /><span>Total steps</span><strong>{stepCount}</strong></div>
          <div><Zap /><span>Trigger model</span><strong>3</strong></div>
        </section>

        <section className="wf-panel registry-panel">
          <div className="wf-panel-head">
            <div>
              <span className="wf-kicker">WORKFLOW REGISTRY</span>
              <h2>Your workflows</h2>
              <p>Select a workflow below. Its full settings open directly underneath.</p>
            </div>
            <div className="wf-search-wrap">
              <Settings2 size={16} />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search workflows..." />
            </div>
          </div>

          {loading ? (
            <div className="wf-empty">Loading workflows...</div>
          ) : filteredWorkflows.length === 0 ? (
            <div className="wf-empty">
              <div className="wf-empty-icon"><Sparkles size={22} /></div>
              <h3>No workflows yet</h3>
              <p>Create a workflow to connect agents and tools in a controlled sequence.</p>
              <button className="wf-button primary" onClick={startNewWorkflow}><Plus size={16} /> Create first workflow</button>
            </div>
          ) : (
            <div className="wf-list">
              {filteredWorkflows.map((workflow, index) => {
                const isSelected = selectedId === workflow._id;
                return (
                  <button
                    key={workflow._id}
                    className={`wf-card ${isSelected ? "selected" : ""}`}
                    onClick={() => loadIntoEditor(workflow)}
                  >
                    <div className="wf-card-index">{String(index + 1).padStart(2, "0")}</div>
                    <div className="wf-card-main">
                      <div className="wf-card-title-row">
                        <h3>{workflow.name}</h3>
                        <span className={`wf-status ${workflow.status.toLowerCase()}`}>
                          {workflow.status === "ACTIVE" && <Play size={11} fill="currentColor" />}
                          {workflow.status === "PAUSED" && <Pause size={11} />}
                          {workflow.status === "DRAFT" && <Settings2 size={11} />}
                          {workflow.status}
                        </span>
                      </div>
                      <p>{workflow.description || "No description provided."}</p>
                      <div className="wf-card-meta">
                        <span><GitBranch size={13} /> {workflow.steps.length} {workflow.steps.length === 1 ? "step" : "steps"}</span>
                        <span><Clock3 size={13} /> {triggerCopy[workflow.triggerType].label}</span>
                      </div>
                    </div>
                    <div className="wf-card-action"><span>{isSelected ? "Editing" : "Open settings"}</span><ArrowRight size={17} /></div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <section ref={settingsRef} className="wf-panel wf-settings-panel">
          <div className="wf-settings-head">
            <div>
              <span className="wf-kicker">WORKFLOW SETTINGS</span>
              <h2>{selectedId ? form.name || "Selected workflow" : "Create workflow"}</h2>
              <p>{selectedId ? "You are editing the selected workflow from the registry above." : "Build the sequence that agents will follow."}</p>
            </div>
            {selectedId && <span className="wf-selected-pill"><Check size={13} /> Selected workflow</span>}
          </div>

          <div className="wf-form-grid">
            <label>
              <span>Workflow name</span>
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Customer Support Resolution" />
            </label>
            <label>
              <span>Status</span>
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as WorkflowRecord["status"] })}>
                <option value="DRAFT">Draft</option>
                <option value="ACTIVE">Active</option>
                <option value="PAUSED">Paused</option>
              </select>
            </label>
            <label className="full">
              <span>Description</span>
              <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="What should this workflow accomplish?" rows={3} />
            </label>
          </div>

          <div className="wf-trigger-box">
            <div className="wf-trigger-copy">
              <span className="wf-kicker">TRIGGER</span>
              <h3>How should this workflow start?</h3>
              <p>{triggerCopy[form.triggerType].description}</p>
            </div>
            <div className="wf-trigger-options">
              {Object.entries(triggerCopy).map(([value, info]) => (
                <button
                  key={value}
                  className={`wf-trigger-option ${form.triggerType === value ? "active" : ""}`}
                  onClick={() => setForm({ ...form, triggerType: value as WorkflowRecord["triggerType"] })}
                >
                  {value === "MANUAL" && <Zap size={16} />}
                  {value === "SCHEDULED" && <Clock3 size={16} />}
                  {value === "EVENT" && <GitBranch size={16} />}
                  <strong>{info.label}</strong>
                  {form.triggerType === value && <Check size={15} />}
                </button>
              ))}
            </div>
          </div>

          <div className="wf-steps-header">
            <div>
              <span className="wf-kicker">EXECUTION SEQUENCE</span>
              <h3>Workflow steps</h3>
              <p>Each step uses one agent. A tool can be attached when that agent needs a specific capability.</p>
            </div>
            <button className="wf-button secondary" onClick={addStep}><Plus size={16} /> Add step</button>
          </div>

          {form.steps.length === 0 ? (
            <div className="wf-step-empty"><GitBranch size={20} /><span>Add your first step to define the workflow sequence.</span><button className="wf-link-btn" onClick={addStep}>Add step</button></div>
          ) : (
            <div className="wf-steps">
              {form.steps.map((step, index) => (
                <div className="wf-step" key={step._id ?? `new-${index}`}>
                  <div className="wf-step-rail">
                    <div className="wf-step-number">{index + 1}</div>
                    {index < form.steps.length - 1 && <div className="wf-step-line" />}
                  </div>
                  <div className="wf-step-body">
                    <div className="wf-step-top">
                      <div className="wf-step-title"><GripVertical size={15} /><strong>Step {index + 1}</strong></div>
                      <div className="wf-step-actions">
                        <button title="Move up" disabled={index === 0} onClick={() => moveStep(index, -1)}><ArrowLeft size={14} /></button>
                        <button title="Move down" disabled={index === form.steps.length - 1} onClick={() => moveStep(index, 1)}><ArrowDown size={14} /></button>
                        <button title="Remove step" className="danger" onClick={() => removeStep(index)}><Trash2 size={14} /></button>
                      </div>
                    </div>

                    <div className="wf-step-grid">
                      <label>
                        <span>Step name</span>
                        <input value={step.name} onChange={(e) => setForm({ ...form, steps: form.steps.map((item, i) => i === index ? { ...item, name: e.target.value } : item) })} />
                      </label>
                      <label>
                        <span>Agent</span>
                        <select value={step.agentId} onChange={(e) => setForm({ ...form, steps: form.steps.map((item, i) => i === index ? { ...item, agentId: e.target.value } : item) })}>
                          <option value="">Select an agent</option>
                          {agents.map((agent) => <option key={agent._id} value={agent._id}>{agent.name} · {agent.riskLevel ?? "LOW"}</option>)}
                        </select>
                      </label>
                      <label>
                        <span>Tool (optional)</span>
                        <select value={step.toolId ?? ""} onChange={(e) => setForm({ ...form, steps: form.steps.map((item, i) => i === index ? { ...item, toolId: e.target.value } : item) })}>
                          <option value="">No tool attached</option>
                          {tools.map((tool) => <option key={tool._id} value={tool._id}>{tool.name} · {tool.riskLevel ?? "LOW"}</option>)}
                        </select>
                      </label>
                      <label className="full">
                        <span>Input template <em>optional</em></span>
                        <textarea value={step.inputTemplate ?? ""} onChange={(e) => setForm({ ...form, steps: form.steps.map((item, i) => i === index ? { ...item, inputTemplate: e.target.value } : item) })} rows={2} placeholder="Use the workflow input or describe what this step should receive." />
                      </label>
                    </div>

                    <label className="wf-checkbox-row">
                      <input type="checkbox" checked={step.continueOnError} onChange={(e) => setForm({ ...form, steps: form.steps.map((item, i) => i === index ? { ...item, continueOnError: e.target.checked } : item) })} />
                      <span><strong>Continue on error</strong><small>Let the next step run even if this step fails.</small></span>
                    </label>
                  </div>
                </div>
              ))}
            </div>
          )}

          {notice && <div className="wf-notice">{notice}</div>}

          <div className="wf-settings-actions">
            {selectedId && <button className="wf-button danger-outline" onClick={deleteSelected}><Trash2 size={16} /> Delete workflow</button>}
            <div />
            <button className="wf-button secondary" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}><ChevronDown size={16} className="rotate-180" /> Back to registry</button>
            <button className="wf-button primary" disabled={saving} onClick={saveWorkflow}><Save size={16} /> {saving ? "Saving..." : selectedId ? "Save workflow" : "Create workflow"}</button>
          </div>
        </section>
      </main>
    </div>
  );
}
