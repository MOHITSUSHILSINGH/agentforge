import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import axios from "axios";
import { Clock3, RotateCcw } from "lucide-react";

import { useAuth } from "../auth/AuthContext";

type Tool = {
  _id: string;
  name: string;
  description?: string;
  type: string;
  endpoint?: string;
  method?: string;
  status: string;
  requiresApproval: boolean;
  riskLevel: string;
};

type Agent = {
  _id: string;
  name: string;
  description?: string;
  instructions?: string;
  model: string;
  temperature?: number;
  status: string;
  riskLevel: string;
  tools?: Tool[];
  currentVersionId?: string;
  versionNumber?: number;
};

function displayAgentModel(model: string | undefined) {
  return model === "gpt-4o-mini"
    ? "gemma3:1b (Local Ollama)"
    : model || "gemma3:1b (Local Ollama)";
}

type AgentVersion = {
  _id: string;
  versionNumber: number;
  name: string;
  description: string;
  instructions: string;
  model: string;
  temperature: number;
  status: string;
  riskLevel: string;
  tools: (string | { _id: string; name?: string })[];
  knowledgeBaseIds: (string | { _id: string; name?: string })[];
  changeNotes: string;
  createdBy?: string | { name?: string; email?: string };
  createdAt: string;
};

const API = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

export default function AgentDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { token } = useAuth();

  const [agent, setAgent] = useState<Agent | null>(null);
  const [tools, setTools] = useState<Tool[]>([]);
  const [selectedTools, setSelectedTools] = useState<string[]>([]);
  const [versions, setVersions] = useState<AgentVersion[]>([]);
  const [restoringVersion, setRestoringVersion] = useState("");
  const [versionError, setVersionError] = useState("");

  const [loading, setLoading] = useState(true);
  const [savingTools, setSavingTools] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Run Agent state
  const [executionInput, setExecutionInput] = useState("");
  const [runningAgent, setRunningAgent] = useState(false);

  async function loadData() {
    if (!token || !id) return;

    try {
      const [agentResponse, toolsResponse, versionsResponse] =
        await Promise.all([
          axios.get(`${API}/agents/${id}`, {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }),

          axios.get(`${API}/tools`, {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }),

          axios.get(`${API}/agents/${id}/versions`, {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }),
        ]);

      const agentData = agentResponse.data.data;

      setAgent(agentData);
      setTools(toolsResponse.data.data ?? []);
      setVersions(versionsResponse.data.data?.versions ?? []);

      setSelectedTools(
        (agentData.tools ?? []).map(
          (tool: Tool) => tool._id
        )
      );
    } catch (error) {
      console.error(
        "Failed to load agent details:",
        error
      );
    } finally {
      setLoading(false);
    }
  }

  async function restoreVersion(version: AgentVersion) {
    if (!token || !id) return;
    const confirmed = window.confirm(
      `Restore version ${version.versionNumber}? This will create a new version and will not delete history.`
    );
    if (!confirmed) return;

    try {
      setRestoringVersion(version._id);
      setVersionError("");
      await axios.post(
        `${API}/agents/${id}/versions/${version._id}/restore`,
        {},
        { headers: { Authorization: `Bearer ${token}` } }
      );
      await loadData();
    } catch (error: any) {
      setVersionError(
        error.response?.data?.message ?? "Could not restore this agent version."
      );
    } finally {
      setRestoringVersion("");
    }
  }

  useEffect(() => {
    loadData();
  }, [id, token]);

  function toggleTool(toolId: string) {
    setSelectedTools((current) => {
      if (current.includes(toolId)) {
        return current.filter(
          (id) => id !== toolId
        );
      }

      return [...current, toolId];
    });
  }

  async function saveTools() {
    if (!token || !id || !agent) return;

    try {
      setSavingTools(true);

      const response = await axios.put(
        `${API}/agents/${id}`,
        {
          name: agent.name,
          description: agent.description,
          instructions: agent.instructions,
          model: agent.model,
          temperature: agent.temperature,
          status: agent.status,
          riskLevel: agent.riskLevel,
          tools: selectedTools,
        },
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      setAgent(response.data.data);

      setSelectedTools(
        (response.data.data.tools ?? []).map(
          (tool: Tool) => tool._id
        )
      );
    } catch (error) {
      console.error(
        "Failed to save tools:",
        error
      );

      alert("Failed to save assigned tools.");
    } finally {
      setSavingTools(false);
    }
  }

  // =====================================================
  // RUN AGENT
  // =====================================================

  async function runAgent() {
    if (!token || !id) return;

    if (!executionInput.trim()) {
      alert("Please enter a task for the agent.");
      return;
    }

    try {
      setRunningAgent(true);

      const response = await axios.post(
        `${API}/executions`,
        {
          agentId: id,
          input: executionInput.trim(),
        },
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      if (response.data.success) {
        setExecutionInput("");

        /*
         * Get the execution ID returned by the backend.
         */
        const executionId =
          response.data?.data?._id ||
          response.data?.execution?._id ||
          response.data?.executionId;

        /*
         * Open the new conversation page.
         */
        if (executionId) {
          navigate(
            `/executions/${executionId}`
          );
        } else {
          /*
           * Fallback if backend doesn't return
           * an execution ID.
           */
          alert(
            "Agent execution queued, but execution ID was not returned."
          );

          navigate("/executions");
        }
      }
    } catch (error) {
      console.error(
        "Failed to run agent:",
        error
      );

      alert(
        "Failed to start agent execution."
      );
    } finally {
      setRunningAgent(false);
    }
  }

  async function deleteAgent() {
    if (!token || !id) return;

    const confirmed = window.confirm(
      "Are you sure you want to delete this agent?"
    );

    if (!confirmed) return;

    try {
      setDeleting(true);

      await axios.delete(
        `${API}/agents/${id}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      navigate("/");
    } catch (error) {
      console.error(
        "Failed to delete agent:",
        error
      );

      alert("Failed to delete agent.");
    } finally {
      setDeleting(false);
    }
  }

  // =====================================================
  // LOADING
  // =====================================================

  if (loading) {
    return (
      <div className="auth-page">
        <p className="muted">
          Loading agent...
        </p>
      </div>
    );
  }

  // =====================================================
  // AGENT NOT FOUND
  // =====================================================

  if (!agent) {
    return (
      <div className="auth-page">
        <p className="muted">
          Agent not found.
        </p>

        <Link to="/">
          Back to Dashboard
        </Link>
      </div>
    );
  }

  // =====================================================
  // PAGE
  // =====================================================

  return (
    <div className="app">

      {/* =====================================================
          SIDEBAR
      ===================================================== */}

      <aside className="sidebar">

        <div className="brand">
          ⚡ AgentForge
        </div>

        <nav>

          <Link to="/">
            Dashboard
          </Link>

          <Link
            className="active"
            to="/agents"
          >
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

      </aside>

      {/* =====================================================
          MAIN CONTENT
      ===================================================== */}

      <main className="main">

        <Link
          to="/"
          className="back-link"
        >
          ← Back to Agents
        </Link>

        <header>

          <div>

            <p className="eyebrow">
              AGENT CONFIGURATION
            </p>

            <h1>
              {agent.name}
            </h1>

            <p className="muted">
              Configure your AI agent and its
              available tools.
            </p>

          </div>

          <div className="agent-detail-actions">

            <Link
              to={`/agents/${agent._id}/edit`}
              className="secondary-button"
            >
              Edit Agent
            </Link>

          </div>

        </header>

        {/* =====================================================
            AGENT OVERVIEW
        ===================================================== */}

        <section className="panel">

          <div className="panel-head">

            <div>

              <h2>
                Agent Overview
              </h2>

              <p className="muted">
                Core configuration of this agent.
              </p>

            </div>

          </div>

          <div className="details-grid">

            <div className="detail-item">

              <span>
                Name
              </span>

              <strong>
                {agent.name}
              </strong>

            </div>

            <div className="detail-item">

              <span>
                Model
              </span>

              <strong>
                {displayAgentModel(agent.model)}
              </strong>

            </div>

            <div className="detail-item">

              <span>
                Status
              </span>

              <strong>
                {agent.status}
              </strong>

            </div>

            <div className="detail-item">

              <span>
                Risk Level
              </span>

              <strong>
                {agent.riskLevel}
              </strong>

            </div>

            <div className="detail-item">

              <span>
                Temperature
              </span>

              <strong>
                {agent.temperature ?? 0.7}
              </strong>

            </div>

            <div className="detail-item">

              <span>
                Assigned Tools
              </span>

              <strong>
                {selectedTools.length}
              </strong>

            </div>

          </div>

          {agent.description && (

            <div className="detail-description">

              <span>
                Description
              </span>

              <p>
                {agent.description}
              </p>

            </div>

          )}

        </section>

        <section className="panel agent-version-panel">
          <div className="panel-head">
            <div>
              <p className="eyebrow">CHANGE MANAGEMENT</p>
              <h2>Configuration versions</h2>
              <p className="muted">
                Current version: {agent.versionNumber || 0}
                {versions[0] ? ` · ${versions.length} saved snapshots` : " · No snapshots yet"}
              </p>
            </div>
            <Clock3 size={18} aria-hidden="true" />
          </div>

          {versionError && <p className="builder-error">{versionError}</p>}

          {versions.length ? (
            <div className="agent-version-list">
              {versions.map((version) => {
                const isCurrent = version._id === agent.currentVersionId;
                const author = typeof version.createdBy === "object"
                  ? version.createdBy?.name || version.createdBy?.email
                  : "Workspace member";
                return (
                  <details className="agent-version-row" key={version._id}>
                    <summary>
                      <span className="agent-version-number">V{version.versionNumber}</span>
                      <span className="agent-version-summary">
                        <strong>{version.changeNotes || "Configuration snapshot"}</strong>
                        <small>{new Date(version.createdAt).toLocaleString()} · {author}</small>
                      </span>
                      {isCurrent ? (
                        <span className="agent-version-current">CURRENT</span>
                      ) : (
                        <button
                          className="agent-version-restore"
                          type="button"
                          disabled={Boolean(restoringVersion)}
                          onClick={(event) => {
                            event.preventDefault();
                            event.stopPropagation();
                            void restoreVersion(version);
                          }}
                          title={`Restore version ${version.versionNumber}`}
                        >
                          <RotateCcw size={14} />
                          {restoringVersion === version._id ? "Restoring..." : "Restore"}
                        </button>
                      )}
                    </summary>
                    <div className="agent-version-details">
                      <div><span>Model</span><strong>{version.model}</strong></div>
                      <div><span>Temperature</span><strong>{version.temperature}</strong></div>
                      <div><span>Risk</span><strong>{version.riskLevel}</strong></div>
                      <div><span>Tools</span><strong>{version.tools?.length ?? 0}</strong></div>
                      <div><span>Knowledge bases</span><strong>{version.knowledgeBaseIds?.length ?? 0}</strong></div>
                      <div className="agent-version-instructions"><span>System instructions</span><p>{version.instructions}</p></div>
                    </div>
                  </details>
                );
              })}
            </div>
          ) : (
            <p className="agent-version-empty">The first version is created when this agent configuration is next saved or executed.</p>
          )}
        </section>

        {/* =====================================================
            INSTRUCTIONS
        ===================================================== */}

        <section className="panel">

          <div className="panel-head">

            <div>

              <h2>
                Instructions
              </h2>

              <p className="muted">
                System instructions used by the
                agent.
              </p>

            </div>

          </div>

          <div className="instructions-box">

            {agent.instructions ||
              "No instructions configured."}

          </div>

        </section>

        {/* =====================================================
            RUN AGENT
        ===================================================== */}

        <section className="panel">

          <div className="panel-head">

            <div>

              <h2>
                Run Agent
              </h2>

              <p className="muted">
                Give this agent a task and start
                an execution.
              </p>

            </div>

          </div>

          <div className="run-agent-form">

            <label htmlFor="execution-input">
              Agent Input
            </label>

            <textarea
              id="execution-input"
              className="execution-input-box"
              value={executionInput}
              onChange={(event) =>
                setExecutionInput(
                  event.target.value
                )
              }
              placeholder="Enter a task for your AI agent..."
              rows={6}
              disabled={runningAgent}
            />

            <div className="run-agent-footer">

              <span className="muted">
                Model: {agent.model}
              </span>

              <button
                className="create-agent-button"
                onClick={runAgent}
                disabled={runningAgent}
              >
                {runningAgent
                  ? "Starting..."
                  : "▶ Run Agent"}
              </button>

            </div>

          </div>

        </section>

        {/* =====================================================
            TOOL ASSIGNMENT
        ===================================================== */}

        <section className="panel">

          <div className="panel-head">

            <div>

              <h2>
                Available Tools
              </h2>

              <p className="muted">
                Select which tools this agent is
                allowed to use.
              </p>

            </div>

            <button
              className="create-agent-button"
              onClick={saveTools}
              disabled={savingTools}
            >
              {savingTools
                ? "Saving..."
                : "Save Tools"}
            </button>

          </div>

          {tools.length === 0 ? (

            <div className="empty">

              <div className="empty-icon">
                🔧
              </div>

              <h3>
                No tools available
              </h3>

              <p>
                Create tools in the Tool Registry
                before assigning them to an agent.
              </p>

              <Link
                to="/tools"
                className="create-agent-button"
              >
                Open Tool Registry
              </Link>

            </div>

          ) : (

            <div className="tool-assignment-list">

              {tools.map((tool) => {

                const selected =
                  selectedTools.includes(
                    tool._id
                  );

                return (

                  <label
                    key={tool._id}
                    className={`tool-assignment-item ${
                      selected
                        ? "selected"
                        : ""
                    }`}
                  >

                    <div className="tool-checkbox">

                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={() =>
                          toggleTool(
                            tool._id
                          )
                        }
                      />

                    </div>

                    <div className="tool-assignment-info">

                      <div className="tool-assignment-header">

                        <strong>
                          {tool.name}
                        </strong>

                        <span
                          className={
                            tool.status ===
                            "ACTIVE"
                              ? "status-active"
                              : "status-disabled"
                          }
                        >
                          {tool.status}
                        </span>

                      </div>

                      <p>
                        {tool.description ||
                          "No description"}
                      </p>

                      <div className="tool-meta">

                        <span>
                          {tool.type}
                        </span>

                        <span>
                          {tool.method}
                        </span>

                        <span>
                          Risk:{" "}
                          {tool.riskLevel}
                        </span>

                        {tool.requiresApproval && (

                          <span>
                            Approval Required
                          </span>

                        )}

                      </div>

                    </div>

                  </label>

                );
              })}

            </div>

          )}

        </section>

        {/* =====================================================
            DANGER ZONE
        ===================================================== */}

        <section className="danger-zone">

          <div>

            <h2>
              Danger Zone
            </h2>

            <p>
              Permanently delete this agent and
              its configuration.
            </p>

          </div>

          <button
            className="delete-button"
            onClick={deleteAgent}
            disabled={deleting}
          >
            {deleting
              ? "Deleting..."
              : "Delete Agent"}
          </button>

        </section>

      </main>

    </div>
  );
}