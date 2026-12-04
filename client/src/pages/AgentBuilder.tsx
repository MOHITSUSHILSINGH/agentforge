import {
  FormEvent,
  useEffect,
  useState,
} from "react";

import {
  useNavigate,
  useParams,
} from "react-router-dom";

import axios from "axios";

import { useAuth } from "../auth/AuthContext";

const API = import.meta.env.VITE_API_URL || "http://localhost:5000/api";
const DEFAULT_OLLAMA_MODEL = "gemma3:1b";

function normalizeAgentModel(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) {
    return DEFAULT_OLLAMA_MODEL;
  }

  const normalized = value.trim();
  return normalized === "gpt-4o-mini"
    ? DEFAULT_OLLAMA_MODEL
    : normalized;
}

/*
 * =========================================================
 * TOOL TYPE
 * =========================================================
 */

type Tool = {
  _id: string;

  name: string;

  description?: string;

  type:
    | "API"
    | "DATABASE"
    | "FUNCTION"
    | "WEBHOOK";

  endpoint?: string;

  method?:
    | "GET"
    | "POST"
    | "PUT"
    | "PATCH"
    | "DELETE";

  status:
    | "ACTIVE"
    | "DISABLED";

  requiresApproval: boolean;

  riskLevel:
    | "LOW"
    | "MEDIUM"
    | "HIGH"
    | "CRITICAL";
};

/*
 * =========================================================
 * KNOWLEDGE BASE TYPE
 * =========================================================
 */

type KnowledgeBase = {
  _id: string;

  name: string;

  description?: string;

  status:
    | "ACTIVE"
    | "ARCHIVED";

  documentCount?: number;

  chunkCount?: number;
};

/*
 * =========================================================
 * AGENT DATA
 * =========================================================
 */

type AgentData = {
  name: string;

  description: string;

  instructions: string;

  model: string;

  temperature: number;

  riskLevel: string;

  status: string;

  tools: string[];

  knowledgeBaseIds: string[];
  changeNotes: string;
};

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
  tools: (string | { _id: string })[];
  knowledgeBaseIds: (string | { _id: string })[];
  changeNotes: string;
  createdAt: string;
};

/*
 * =========================================================
 * HELPER
 * =========================================================
 */

function normalizeKnowledgeBaseIds(
  value: unknown
): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((item: any) => {
      if (typeof item === "string") {
        return item;
      }

      if (
        item &&
        typeof item === "object" &&
        typeof item._id === "string"
      ) {
        return item._id;
      }

      return "";
    })
    .filter(Boolean);
}

/*
 * =========================================================
 * COMPONENT
 * =========================================================
 */

export default function AgentBuilder() {
  const navigate = useNavigate();

  const { id } = useParams();

  const { token } = useAuth();

  const isEditMode = Boolean(id);

  /*
   * =========================================================
   * AGENT STATE
   * =========================================================
   */

  const [name, setName] =
    useState("");

  const [description, setDescription] =
    useState("");

  const [instructions, setInstructions] =
    useState("");

  /*
   * AgentForge local models
   */

  const [model, setModel] =
    useState("gemma3:1b");

  const [temperature, setTemperature] =
    useState(0.7);

  const [riskLevel, setRiskLevel] =
    useState("LOW");

  const [status, setStatus] =
    useState("DRAFT");

  /*
   * =========================================================
   * TOOL STATE
   * =========================================================
   */

  const [availableTools, setAvailableTools] =
    useState<Tool[]>([]);

  const [selectedTools, setSelectedTools] =
    useState<string[]>([]);

  const [loadingTools, setLoadingTools] =
    useState(false);

  /*
   * =========================================================
   * KNOWLEDGE BASE STATE
   * =========================================================
   */

  const [
    availableKnowledgeBases,
    setAvailableKnowledgeBases,
  ] = useState<KnowledgeBase[]>([]);

  const [
    selectedKnowledgeBases,
    setSelectedKnowledgeBases,
  ] = useState<string[]>([]);

  const [
    loadingKnowledgeBases,
    setLoadingKnowledgeBases,
  ] = useState(false);

  /*
   * =========================================================
   * GENERAL STATE
   * =========================================================
   */

  const [loading, setLoading] =
    useState(false);

  const [loadingAgent, setLoadingAgent] =
    useState(isEditMode);

  const [error, setError] =
    useState("");

  const [changeNotes, setChangeNotes] =
    useState("");

  const [agentVersions, setAgentVersions] =
    useState<AgentVersion[]>([]);

  const [versionLoadError, setVersionLoadError] =
    useState("");

  const [versionNotice, setVersionNotice] =
    useState("");

  const [selectedVersionId, setSelectedVersionId] =
    useState("");

  const [currentVersionId, setCurrentVersionId] =
    useState("");

  /*
   * =========================================================
   * LOAD AVAILABLE TOOLS
   * =========================================================
   */

  useEffect(() => {
    async function loadTools() {
      if (!token) {
        return;
      }

      try {
        setLoadingTools(true);

        const response =
          await axios.get(
            `${API}/tools`,
            {
              headers: {
                Authorization:
                  `Bearer ${token}`,
              },
            }
          );

        const tools =
          response.data.data ?? [];

        /*
         * Only ACTIVE tools can be assigned
         * to an agent.
         */

        const activeTools =
          tools.filter(
            (tool: Tool) =>
              tool.status === "ACTIVE"
          );

        setAvailableTools(
          activeTools
        );
      } catch (err) {
        console.error(
          "Failed to load tools:",
          err
        );

        setError(
          "Failed to load available tools."
        );
      } finally {
        setLoadingTools(false);
      }
    }

    loadTools();
  }, [token]);

  /*
   * =========================================================
   * LOAD AVAILABLE KNOWLEDGE BASES
   * =========================================================
   */

  useEffect(() => {
    async function loadKnowledgeBases() {
      if (!token) {
        return;
      }

      try {
        setLoadingKnowledgeBases(true);

        const response =
          await axios.get(
            `${API}/knowledge-bases`,
            {
              headers: {
                Authorization:
                  `Bearer ${token}`,
              },
            }
          );

        /*
         * Current Knowledge Base API returns
         * the list in response.data.data.
         */

        let knowledgeBases =
          response.data.data;

        /*
         * Small compatibility layer in case the
         * API returns an object containing
         * knowledgeBases.
         */

        if (
          !Array.isArray(
            knowledgeBases
          ) &&
          Array.isArray(
            knowledgeBases?.knowledgeBases
          )
        ) {
          knowledgeBases =
            knowledgeBases.knowledgeBases;
        }

        if (
          !Array.isArray(
            knowledgeBases
          )
        ) {
          knowledgeBases = [];
        }

        /*
         * Active bases can be added; existing inactive assignments
         * remain removable below.
         */

        setAvailableKnowledgeBases(
          knowledgeBases
        );
      } catch (err) {
        console.error(
          "Failed to load knowledge bases:",
          err
        );

        /*
         * Don't block the entire builder.
         * The rest of the agent can still
         * be configured.
         */

        setError(
          "Failed to load available knowledge bases."
        );
      } finally {
        setLoadingKnowledgeBases(false);
      }
    }

    loadKnowledgeBases();
  }, [token]);

  /*
   * =========================================================
   * LOAD EXISTING AGENT
   * =========================================================
   */

  useEffect(() => {
    async function loadAgent() {
      if (
        !isEditMode ||
        !id ||
        !token
      ) {
        setLoadingAgent(false);

        return;
      }

      try {
        setLoadingAgent(true);

        setError("");

        const headers = {
          Authorization: `Bearer ${token}`,
        };
        const response = await axios.get(`${API}/agents/${id}`, { headers });
        const agent = response.data.data;

        try {
          const versionsResponse = await axios.get(
            `${API}/agents/${id}/versions`,
            { headers }
          );
          const versions =
            (versionsResponse.data.data?.versions ?? []) as AgentVersion[];
          setAgentVersions(versions);
          setVersionLoadError("");
          const currentId = agent.currentVersionId
            ? String(agent.currentVersionId)
            : versions[0]?._id ?? "";
          setCurrentVersionId(currentId);
          setSelectedVersionId(currentId);
        } catch (versionError) {
          console.error("Failed to load agent versions:", versionError);
          setAgentVersions([]);
          setVersionLoadError("Version history is unavailable. You can still edit and save this agent.");
        }

        /*
         * ===================================================
         * BASIC AGENT CONFIGURATION
         * ===================================================
         */

        setName(
          agent.name || ""
        );

        setDescription(
          agent.description || ""
        );

        setInstructions(
          agent.instructions || ""
        );

        /*
         * IMPORTANT:
         * Preserve the model stored in MongoDB.
         */

        setModel(
          normalizeAgentModel(agent.model)
        );

        setTemperature(
          typeof agent.temperature ===
            "number"
            ? agent.temperature
            : 0.7
        );

        setRiskLevel(
          agent.riskLevel ||
            "LOW"
        );

        setStatus(
          agent.status ||
            "DRAFT"
        );

        /*
         * ===================================================
         * LOAD ASSIGNED TOOLS
         * ===================================================
         */

        if (
          Array.isArray(
            agent.tools
          )
        ) {
          const toolIds =
            agent.tools.map(
              (
                tool:
                  | string
                  | Tool
              ) =>
                typeof tool ===
                "string"
                  ? tool
                  : tool._id
            );

          setSelectedTools(
            toolIds
          );
        } else {
          setSelectedTools(
            []
          );
        }

        /*
         * ===================================================
         * LOAD ASSIGNED KNOWLEDGE BASES
         * ===================================================
         */

        const knowledgeBaseIds =
          normalizeKnowledgeBaseIds(
            agent.knowledgeBaseIds
          );

        setSelectedKnowledgeBases(
          knowledgeBaseIds
        );
      } catch (err: any) {
        console.error(
          "Failed to load agent:",
          err
        );

        setError(
          err.response?.data
            ?.message ||
            "Failed to load agent."
        );
      } finally {
        setLoadingAgent(false);
      }
    }

    loadAgent();
  }, [
    id,
    token,
    isEditMode,
  ]);

  function loadVersionIntoEditor(versionId: string) {
    setSelectedVersionId(versionId);
    const version = agentVersions.find((item) => item._id === versionId);
    if (!version) return;

    setName(version.name);
    setDescription(version.description ?? "");
    setInstructions(version.instructions);
    setModel(normalizeAgentModel(version.model));
    setTemperature(version.temperature);
    setStatus(version.status);
    setRiskLevel(version.riskLevel);
    setSelectedTools(
      version.tools.map((tool) =>
        typeof tool === "string" ? tool : tool._id
      )
    );
    setSelectedKnowledgeBases(
      normalizeKnowledgeBaseIds(version.knowledgeBaseIds)
    );
    setChangeNotes(`Restored configuration from version ${version.versionNumber}`);
    setError("");
  }

  /*
   * =========================================================
   * TOOL SELECTION
   * =========================================================
   */

  function toggleTool(
    toolId: string
  ) {
    setSelectedTools(
      (previous) =>
        previous.includes(
          toolId
        )
          ? previous.filter(
              (currentId) =>
                currentId !==
                toolId
            )
          : [
              ...previous,
              toolId,
            ]
    );
  }

  /*
   * =========================================================
   * KNOWLEDGE BASE SELECTION
   * =========================================================
   */

  function toggleKnowledgeBase(
    knowledgeBaseId: string
  ) {
    setSelectedKnowledgeBases(
      (previous) =>
        previous.includes(
          knowledgeBaseId
        )
          ? previous.filter(
              (currentId) =>
                currentId !==
                knowledgeBaseId
            )
          : [
              ...previous,
              knowledgeBaseId,
            ]
    );
  }

  /*
   * =========================================================
   * SUBMIT
   * =========================================================
   */

  async function handleSubmit(
    e: FormEvent
  ) {
    e.preventDefault();

    setError("");

    /*
     * ===================================================
     * VALIDATION
     * ===================================================
     */

    if (!name.trim()) {
      setError(
        "Agent name is required."
      );

      return;
    }

    if (!instructions.trim()) {
      setError(
        "System instructions are required."
      );

      return;
    }

    if (!token) {
      setError(
        "Authentication token not found. Please login again."
      );

      return;
    }

    /*
     * ===================================================
     * BUILD AGENT DATA
     * ===================================================
     */

    setLoading(true);

    const agentData: AgentData = {
      name:
        name.trim(),

      description:
        description.trim(),

      instructions:
        instructions.trim(),

      /*
       * Save exactly what is selected
       * in the Agent Builder.
       */

      model,

      temperature,

      riskLevel,

      status,

      /*
       * Selected tools
       */

      tools:
        selectedTools,

      /*
       * Selected Knowledge Bases
       */

      knowledgeBaseIds:
        selectedKnowledgeBases,

      changeNotes:
        changeNotes.trim(),
    };

    try {
      /*
       * =================================================
       * EDIT EXISTING AGENT
       * =================================================
       */

      if (
        isEditMode &&
        id
      ) {
        await axios.put(
          `${API}/agents/${id}`,
          agentData,
          {
            headers: {
              Authorization:
                `Bearer ${token}`,
            },
          }
        );

        /*
         * Return to agent details.
         */

        navigate(
          `/agents/${id}`
        );

        return;
      }

      /*
       * =================================================
       * CREATE NEW AGENT
       * =================================================
       */

      await axios.post(
        `${API}/agents`,
        agentData,
        {
          headers: {
            Authorization:
              `Bearer ${token}`,
          },
        }
      );

      navigate("/");
    } catch (err: any) {
      console.error(
        isEditMode
          ? "Failed to update agent:"
          : "Failed to create agent:",
        err
      );

      setError(
        err.response?.data
          ?.message ||
          (
            isEditMode
              ? "Failed to update agent."
              : "Failed to create agent."
          )
      );
    } finally {
      setLoading(false);
    }
  }

  async function createVersionSnapshot() {
    if (!token || !id || !isEditMode) return;
    if (!name.trim() || !instructions.trim()) {
      setError("Enter an agent name and system instructions before saving a version.");
      return;
    }

    setLoading(true);
    setError("");
    setVersionNotice("");

    try {
      const response = await axios.put(
        `${API}/agents/${id}`,
        {
          name: name.trim(),
          description: description.trim(),
          instructions: instructions.trim(),
          model,
          temperature,
          riskLevel,
          status,
          tools: selectedTools,
          knowledgeBaseIds: selectedKnowledgeBases,
          changeNotes: changeNotes.trim(),
          forceNewVersion: true,
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      const savedVersionNumber = Number(
        response.data.data?.versionNumber
      );
      const newCurrentVersionId = String(
        response.data.data?.currentVersionId ?? ""
      );
      const historyResponse = await axios.get(
        `${API}/agents/${id}/versions`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const versions =
        (historyResponse.data.data?.versions ?? []) as AgentVersion[];
      const nextVersionNumber = Number.isInteger(savedVersionNumber)
        ? savedVersionNumber
        : Math.max(0, ...versions.map((version) => version.versionNumber)) + 1;
      setAgentVersions(versions);
      setCurrentVersionId(newCurrentVersionId);
      setSelectedVersionId(newCurrentVersionId);
      setChangeNotes("");
      setVersionNotice(
        response.data.message ||
          `Version ${nextVersionNumber} saved.`
      );
    } catch (versionError: any) {
      setError(
        versionError.response?.data?.message ??
          "Could not save this version. Your existing agent configuration is unchanged."
      );
    } finally {
      setLoading(false);
    }
  }

  /*
   * =========================================================
   * LOADING EXISTING AGENT
   * =========================================================
   */

  if (loadingAgent) {
    return (
      <div className="builder-page">
        <div className="builder-container">
          <div className="empty-state">
            <h2>
              Loading Agent...
            </h2>

            <p className="muted">
              Loading your agent
              configuration.
            </p>
          </div>
        </div>
      </div>
    );
  }

  /*
   * =========================================================
   * PAGE
   * =========================================================
   */

  return (
    <div className="builder-page">
      <div className="builder-container">

        {/* =================================================
            HEADER
        ================================================= */}

        <div className="builder-header">
          <div>
            <p className="eyebrow">
              AGENT CONFIGURATION
            </p>

            <h1>
              {isEditMode
                ? "Edit Agent"
                : "Create New Agent"}
            </h1>

            <p className="muted">
              Configure the identity,
              intelligence, tools,
              knowledge and governance
              of your AI agent.
            </p>
          </div>

          <button
            type="button"
            className="secondary-button"
            onClick={() =>
              isEditMode && id
                ? navigate(
                    `/agents/${id}`
                  )
                : navigate("/")
            }
            disabled={loading}
          >
            Cancel
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
        >

          {/* =================================================
              AGENT IDENTITY
          ================================================= */}

          <section className="builder-section">

            <div className="section-title">
              <div>
                <h2>
                  Agent Identity
                </h2>

                <p className="muted">
                  Define what this agent
                  is and what it does.
                </p>
              </div>
            </div>

            <div className="form-grid">

              {/* Agent Name */}

              <div className="form-field full">
                <label>
                  Agent Name
                </label>

                <input
                  type="text"
                  placeholder="Customer Support Agent"
                  value={name}
                  onChange={(e) =>
                    setName(
                      e.target.value
                    )
                  }
                />
              </div>

              {/* Description */}

              <div className="form-field full">
                <label>
                  Description
                </label>

                <input
                  type="text"
                  placeholder="Handles customer support requests"
                  value={
                    description
                  }
                  onChange={(e) =>
                    setDescription(
                      e.target.value
                    )
                  }
                />
              </div>

              {/* Status */}

              <div className="form-field">
                <label>
                  Status
                </label>

                <select
                  value={status}
                  onChange={(e) =>
                    setStatus(
                      e.target.value
                    )
                  }
                >
                  <option value="DRAFT">
                    Draft
                  </option>

                  <option value="ACTIVE">
                    Active
                  </option>

                  <option value="PAUSED">
                    Paused
                  </option>
                </select>
              </div>

            </div>
          </section>

          {/* =================================================
              AI CONFIGURATION
          ================================================= */}

          <section className="builder-section">

            <div className="section-title">
              <div>
                <h2>
                  AI Configuration
                </h2>

                <p className="muted">
                  Configure how the agent
                  thinks and behaves.
                </p>
              </div>
            </div>

            <div className="form-grid">

              {/* AI MODEL */}

              <div className="form-field">

                <label>
                  AI Model
                </label>

                <select
                  value={model}
                  onChange={(e) =>
                    setModel(
                      e.target.value
                    )
                  }
                >
                  <option value="gemma3:1b">
                    Gemma 3 1B (Local)
                  </option>

                  <option value="qwen3:1.7b">
                    Qwen3 1.7B (Local)
                  </option>
                </select>

                <small className="muted">
                  Select the local Ollama
                  model used by this agent.
                </small>

              </div>

              {/* TEMPERATURE */}

              <div className="form-field">

                <label>
                  Temperature{" "}

                  <span className="value">
                    {temperature}
                  </span>
                </label>

                <input
                  type="range"
                  min="0"
                  max="2"
                  step="0.1"
                  value={
                    temperature
                  }
                  onChange={(e) =>
                    setTemperature(
                      Number(
                        e.target.value
                      )
                    )
                  }
                />

                <div className="range-labels">
                  <span>
                    Precise
                  </span>

                  <span>
                    Creative
                  </span>
                </div>

              </div>

              {/* SYSTEM INSTRUCTIONS */}

              <div className="form-field full">

                <label>
                  System Instructions
                </label>

                <textarea
                  rows={8}
                  placeholder="You are a professional customer support AI agent..."
                  value={
                    instructions
                  }
                  onChange={(e) =>
                    setInstructions(
                      e.target.value
                    )
                  }
                />

              </div>

            </div>
          </section>

          {/* =================================================
              AGENT TOOLS
          ================================================= */}

          <section className="builder-section">

            <div className="section-title">
              <div>
                <h2>
                  Agent Tools
                </h2>

                <p className="muted">
                  Select the capabilities
                  this AI agent is allowed
                  to use.
                </p>
              </div>
            </div>

            {loadingTools ? (

              <p className="muted">
                Loading available tools...
              </p>

            ) : availableTools.length ===
              0 ? (

              <div className="empty">

                <div className="empty-icon">
                  ⚙
                </div>

                <h3>
                  No active tools available
                </h3>

                <p>
                  Create and activate a
                  tool from the Tools page
                  before assigning it to
                  this agent.
                </p>

                <button
                  type="button"
                  className="secondary-button"
                  onClick={() =>
                    navigate("/tools")
                  }
                >
                  Manage Tools
                </button>

              </div>

            ) : (

              <div className="agent-tool-grid">

                {availableTools.map(
                  (tool) => {

                    const isSelected =
                      selectedTools.includes(
                        tool._id
                      );

                    return (
                      <div
                        key={
                          tool._id
                        }
                        className={
                          isSelected
                            ? "agent-tool-card selected"
                            : "agent-tool-card"
                        }
                      >

                        <label className="agent-tool-checkbox">

                          <input
                            type="checkbox"
                            checked={
                              isSelected
                            }
                            onChange={() =>
                              toggleTool(
                                tool._id
                              )
                            }
                          />

                          <div className="agent-tool-content">

                            <div className="agent-tool-header">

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
                                {
                                  tool.status
                                }
                              </span>

                            </div>

                            <p className="muted">
                              {
                                tool.description ||
                                "No description"
                              }
                            </p>

                            <div className="agent-tool-meta">

                              <span>
                                {tool.type}
                              </span>

                              {tool.method && (
                                <span>
                                  {
                                    tool.method
                                  }
                                </span>
                              )}

                              <span>
                                {
                                  tool.riskLevel
                                }{" "}
                                RISK
                              </span>

                              {tool.requiresApproval && (
                                <span className="approval-chip">
                                  APPROVAL REQUIRED
                                </span>
                              )}

                            </div>

                          </div>

                        </label>

                      </div>
                    );
                  }
                )}

              </div>
            )}

            {/* Selected Tool Count */}

            {availableTools.length >
              0 && (
              <div className="tool-selection-summary">

                <strong>
                  {
                    selectedTools.length
                  }
                </strong>{" "}

                {
                  selectedTools.length ===
                  1
                    ? "tool"
                    : "tools"
                }{" "}
                selected for this agent.

              </div>
            )}

          </section>

          {/* =================================================
              KNOWLEDGE BASES
          ================================================= */}

          <section className="builder-section">

            <div className="section-title">
              <div>
                <h2>
                  Agent Knowledge
                </h2>

                <p className="muted">
                  Connect this agent to
                  your uploaded knowledge
                  so it can retrieve relevant
                  information during execution.
                </p>
              </div>
            </div>

            {loadingKnowledgeBases ? (

              <p className="muted">
                Loading available knowledge bases...
              </p>

            ) : availableKnowledgeBases.length ===
              0 ? (

              <div className="empty">

                <div className="empty-icon">
                  📚
                </div>

                <h3>
                  No active knowledge bases available
                </h3>

                <p>
                  Create a Knowledge Base
                  and upload documents from
                  the Knowledge page before
                  assigning knowledge to this agent.
                </p>

                <button
                  type="button"
                  className="secondary-button"
                  onClick={() =>
                    navigate(
                      "/knowledge"
                    )
                  }
                >
                  Manage Knowledge
                </button>

              </div>

            ) : (

              <div className="agent-tool-grid">

                {availableKnowledgeBases.map(
                  (knowledgeBase) => {

                    const isSelected =
                      selectedKnowledgeBases.includes(
                        knowledgeBase._id
                      );
                    const isActive =
                      knowledgeBase.status === "ACTIVE";

                    return (
                      <div
                        key={
                          knowledgeBase._id
                        }
                        className={
                          isSelected
                            ? "agent-tool-card selected"
                            : "agent-tool-card"
                        }
                      >

                        <label className="agent-tool-checkbox">

                          <input
                            type="checkbox"
                            checked={
                              isSelected
                            }
                            disabled={!isActive && !isSelected}
                            onChange={() =>
                              toggleKnowledgeBase(
                                knowledgeBase._id
                              )
                            }
                          />

                          <div className="agent-tool-content">

                            <div className="agent-tool-header">

                              <strong>
                                {
                                  knowledgeBase.name
                                }
                              </strong>

                              <span className={
                                isActive
                                  ? "status-active"
                                  : "status-disabled"
                              }>
                                {knowledgeBase.status}
                              </span>

                            </div>

                            <p className="muted">
                              {
                                knowledgeBase.description ||
                                "Knowledge Base"
                              }
                            </p>

                            <div className="agent-tool-meta">

                              <span>
                                {
                                  knowledgeBase.documentCount ??
                                  0
                                }{" "}
                                documents
                              </span>

                              <span>
                                {
                                  knowledgeBase.chunkCount ??
                                  0
                                }{" "}
                                chunks
                              </span>

                              <span>
                                SEMANTIC SEARCH
                              </span>

                            </div>

                          </div>

                        </label>

                        <button
                          type="button"
                          className="secondary-button"
                          disabled={!isActive && !isSelected}
                          onClick={() =>
                            toggleKnowledgeBase(knowledgeBase._id)
                          }
                        >
                          {isSelected ? "Remove" : "Add"}
                        </button>

                      </div>
                    );
                  }
                )}

              </div>
            )}

            {/* Selected Knowledge Base Count */}

            {availableKnowledgeBases.length >
              0 && (
              <div className="tool-selection-summary">

                <strong>
                  {
                    selectedKnowledgeBases.length
                  }
                </strong>{" "}

                {
                  selectedKnowledgeBases.length ===
                  1
                    ? "knowledge base"
                    : "knowledge bases"
                }{" "}
                connected to this agent.

              </div>
            )}

            {selectedKnowledgeBases.some(
              (knowledgeBaseId) =>
                !availableKnowledgeBases.some(
                  (knowledgeBase) =>
                    knowledgeBase._id === knowledgeBaseId
                )
            ) && (
              <div className="tool-selection-summary">
                <strong>Unavailable assignments</strong>
                <ul>
                  {selectedKnowledgeBases
                    .filter(
                      (knowledgeBaseId) =>
                        !availableKnowledgeBases.some(
                          (knowledgeBase) =>
                            knowledgeBase._id === knowledgeBaseId
                        )
                    )
                    .map((knowledgeBaseId) => (
                      <li key={knowledgeBaseId}>
                        Knowledge base {knowledgeBaseId.slice(-6)} is no longer active or available.
                        <button
                          type="button"
                          className="secondary-button"
                          onClick={() =>
                            toggleKnowledgeBase(knowledgeBaseId)
                          }
                        >
                          Remove
                        </button>
                      </li>
                    ))}
                </ul>
              </div>
            )}

          </section>

          {/* =================================================
              GOVERNANCE
          ================================================= */}

          <section className="builder-section">

            <div className="section-title">

              <div>

                <h2>
                  Governance
                </h2>

                <p className="muted">
                  Control the level of risk
                  associated with this agent.
                </p>

              </div>

            </div>

            <div className="form-grid">

              <div className="form-field">

                <label>
                  Risk Level
                </label>

                <select
                  value={riskLevel}
                  onChange={(e) =>
                    setRiskLevel(
                      e.target.value
                    )
                  }
                >

                  <option value="LOW">
                    Low Risk
                  </option>

                  <option value="MEDIUM">
                    Medium Risk
                  </option>

                  <option value="HIGH">
                    High Risk
                  </option>

                  <option value="CRITICAL">
                    Critical Risk
                  </option>

                </select>

              </div>

            </div>

            <div className="governance-info">

              <strong>
                Governance will control
                agent actions.
              </strong>

              <p>
                Later, high-risk actions
                can require human approval
                before execution.
              </p>

            </div>

          </section>

          {isEditMode && (
            <section className="builder-section version-notes-section">
              <div className="section-title">
                <div>
                  <h2>Agent version</h2>
                  <p className="muted">Load a saved configuration into this editor. Saving changes creates a new version; saved versions are never overwritten.</p>
                </div>
              </div>
              <div className="form-grid">
                <div className="form-field">
                  <label htmlFor="agent-version-select">Load version</label>
                  <select
                    id="agent-version-select"
                    value={selectedVersionId}
                    onChange={(event) => loadVersionIntoEditor(event.target.value)}
                    disabled={loading || Boolean(versionLoadError)}
                  >
                    {!agentVersions.length && <option value="">No saved versions available</option>}
                    {agentVersions.map((version) => (
                      <option value={version._id} key={version._id}>
                        Version {version.versionNumber}{version._id === currentVersionId ? " (current)" : ""}
                      </option>
                    ))}
                  </select>
                  {versionLoadError && <small className="version-selector-error">{versionLoadError}</small>}
                </div>
                <div className="form-field">
                  <label htmlFor="agent-change-notes">Change note for the next version</label>
                  <input
                    id="agent-change-notes"
                    value={changeNotes}
                    onChange={(event) => setChangeNotes(event.target.value)}
                    maxLength={1000}
                    placeholder="e.g. Clarify refund eligibility and escalation steps"
                  />
                  <button
                    type="button"
                    className="secondary-button version-create-button"
                    onClick={createVersionSnapshot}
                    disabled={loading || loadingAgent}
                  >
                    Save as Version {Math.max(
                      0,
                      ...agentVersions.map((version) => version.versionNumber)
                    ) + 1}
                  </button>
                </div>
              </div>
              {versionNotice && <p className="version-selector-success">{versionNotice}</p>}
            </section>
          )}

          {/* =================================================
              ERROR
          ================================================= */}

          {error && (
            <div className="builder-error">
              {error}
            </div>
          )}

          {/* =================================================
              ACTIONS
          ================================================= */}

          <div className="builder-actions">

            <button
              type="button"
              className="secondary-button"
              onClick={() =>
                isEditMode && id
                  ? navigate(
                      `/agents/${id}`
                    )
                  : navigate("/")
              }
              disabled={loading}
            >
              Cancel
            </button>

            <button
              type="submit"
              className="primary-button"
              disabled={loading}
            >
              {loading
                ? isEditMode
                  ? "Saving Changes..."
                  : "Creating Agent..."
                : isEditMode
                ? "Save Changes"
                : "Create Agent"}
            </button>

          </div>

        </form>

      </div>
    </div>
  );
}