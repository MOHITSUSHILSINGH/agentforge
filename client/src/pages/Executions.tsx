import { useEffect, useState } from "react";
import { useAuth } from "../auth/AuthContext";

const API = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

type Execution = {
  _id: string;
  input: string;
  output?: string;
  status: string;
  error?: string;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;

  agentId?: {
    _id: string;
    name: string;
    model?: string;
    status?: string;
    riskLevel?: string;
  };
};

export default function Executions() {
  const { token } = useAuth();

  const [executions, setExecutions] = useState<Execution[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [selectedExecution, setSelectedExecution] =
    useState<Execution | null>(null);

  const [selectedContent, setSelectedContent] = useState<
    "input" | "output" | null
  >(null);

  async function loadExecutions() {
    if (!token) {
      setError("Authentication token not found.");
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      setError("");

      const response = await fetch(`${API}/executions`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.message || "Failed to load executions."
        );
      }

      // IMPORTANT:
      // AgentForge API returns execution records in data.data
      setExecutions(data.data ?? []);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to load executions."
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (token) {
      loadExecutions();
    }
  }, [token]);

  function openDetails(
    execution: Execution,
    content: "input" | "output"
  ) {
    setSelectedExecution(execution);
    setSelectedContent(content);
  }

  function closeDetails() {
    setSelectedExecution(null);
    setSelectedContent(null);
  }

  function getStatusClass(status: string) {
    return `execution-status status-${status
      .toLowerCase()
      .replace("_", "-")}`;
  }

  function formatDate(date: string) {
    return new Date(date).toLocaleString();
  }

  function getContent() {
    if (!selectedExecution || !selectedContent) {
      return "";
    }

    if (selectedContent === "input") {
      return (
        selectedExecution.input ||
        "No input available."
      );
    }

    if (selectedExecution.status === "FAILED") {
      return (
        selectedExecution.error ||
        selectedExecution.output ||
        "Execution failed."
      );
    }

    return (
      selectedExecution.output ||
      "No output available."
    );
  }

  async function copyContent() {
    try {
      await navigator.clipboard.writeText(
        getContent()
      );

      alert("Copied to clipboard.");
    } catch {
      alert("Failed to copy content.");
    }
  }

  return (
    <>
      <div className="page-container">

        {/* =====================================================
            PAGE HEADER
        ===================================================== */}

        <div className="page-header">

          <div>
            <h1>Execution History</h1>

            <p>
              Monitor and review your AI agent executions.
            </p>
          </div>

          <button
            type="button"
            className="refresh-button"
            onClick={loadExecutions}
            disabled={loading}
          >
            {loading
              ? "Refreshing..."
              : "Refresh"}
          </button>

        </div>

        {/* =====================================================
            ERROR
        ===================================================== */}

        {error && (
          <div className="error-message">
            {error}
          </div>
        )}

        {/* =====================================================
            LOADING
        ===================================================== */}

        {loading ? (

          <div className="empty-state">

            <h2>
              Loading executions...
            </h2>

            <p>
              Please wait while we retrieve
              your execution history.
            </p>

          </div>

        ) : executions.length === 0 ? (

          /* =====================================================
             EMPTY STATE
          ===================================================== */

          <div className="empty-state">

            <h2>
              No executions yet
            </h2>

            <p>
              Run an AI agent to see its
              execution history here.
            </p>

          </div>

        ) : (

          /* =====================================================
             EXECUTION TABLE
          ===================================================== */

          <div className="executions-table-container">

            <table className="executions-table">

              <thead>

                <tr>

                  <th>
                    Agent
                  </th>

                  <th>
                    Status
                  </th>

                  <th>
                    Input
                  </th>

                  <th>
                    Output
                  </th>

                  <th>
                    Created
                  </th>

                </tr>

              </thead>

              <tbody>

                {executions.map(
                  (execution) => (

                    <tr
                      key={execution._id}
                    >

                      {/* AGENT */}

                      <td>

                        <strong>
                          {execution.agentId?.name ||
                            "Unknown Agent"}
                        </strong>

                      </td>

                      {/* STATUS */}

                      <td>

                        <span
                          className={getStatusClass(
                            execution.status
                          )}
                        >
                          {execution.status}
                        </span>

                      </td>

                      {/* INPUT */}

                      <td>

                        <button
                          type="button"
                          className="execution-preview execution-input-preview"
                          onClick={() =>
                            openDetails(
                              execution,
                              "input"
                            )
                          }
                          title="Click to view full input"
                        >

                          {execution.input ||
                            "No input available."}

                        </button>

                      </td>

                      {/* OUTPUT */}

                      <td>

                        <button
                          type="button"
                          className="execution-preview execution-output-preview"
                          onClick={() =>
                            openDetails(
                              execution,
                              "output"
                            )
                          }
                          title="Click to view full output"
                        >

                          {execution.status ===
                          "FAILED"
                            ? execution.error ||
                              execution.output ||
                              "Execution failed."
                            : execution.output ||
                              "No output available."}

                        </button>

                      </td>

                      {/* CREATED */}

                      <td>

                        {formatDate(
                          execution.createdAt
                        )}

                      </td>

                    </tr>

                  )
                )}

              </tbody>

            </table>

          </div>

        )}

      </div>

      {/* =====================================================
          EXECUTION DETAILS MODAL
      ===================================================== */}

      {selectedExecution &&
        selectedContent && (

          <div
            className="execution-modal-overlay"
            onClick={closeDetails}
          >

            <div
              className="execution-modal"
              onClick={(e) =>
                e.stopPropagation()
              }
            >

              {/* =================================================
                  MODAL HEADER
              ================================================= */}

              <div className="execution-modal-header">

                <div>

                  <p className="execution-modal-eyebrow">
                    EXECUTION DETAILS
                  </p>

                  <h2>
                    {selectedExecution
                      .agentId?.name ||
                      "Agent Execution"}
                  </h2>

                </div>

                <button
                  type="button"
                  className="execution-modal-close"
                  onClick={closeDetails}
                  aria-label="Close"
                >
                  ×
                </button>

              </div>

              {/* =================================================
                  EXECUTION META
              ================================================= */}

              <div className="execution-modal-meta">

                <div className="execution-meta-item">

                  <span>
                    Status
                  </span>

                  <span
                    className={getStatusClass(
                      selectedExecution.status
                    )}
                  >
                    {selectedExecution.status}
                  </span>

                </div>

                <div className="execution-meta-item">

                  <span>
                    Model
                  </span>

                  <strong>
                    {selectedExecution.agentId
                      ?.model ||
                      "Local Model"}
                  </strong>

                </div>

                <div className="execution-meta-item">

                  <span>
                    Created
                  </span>

                  <strong>
                    {formatDate(
                      selectedExecution.createdAt
                    )}
                  </strong>

                </div>

              </div>

              {/* =================================================
                  CONTENT
              ================================================= */}

              <div className="execution-modal-section">

                <div className="execution-modal-section-header">

                  <h3>
                    {selectedContent ===
                    "input"
                      ? "Agent Input"
                      : "AI Output"}
                  </h3>

                  <button
                    type="button"
                    className="copy-button"
                    onClick={copyContent}
                  >
                    Copy
                  </button>

                </div>

                <div className="execution-full-content">

                  {getContent()}

                </div>

              </div>

              {/* =================================================
                  MODAL FOOTER
              ================================================= */}

              <div className="execution-modal-footer">

                <span>
                  Execution ID:{" "}
                  {selectedExecution._id}
                </span>

                <button
                  type="button"
                  className="primary-button"
                  onClick={closeDetails}
                >
                  Close
                </button>

              </div>

            </div>

          </div>

        )}
    </>
  );
}