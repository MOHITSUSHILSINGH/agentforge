import { FormEvent, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import axios from "axios";
import { useAuth } from "../auth/AuthContext";

const API = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

type Execution = {
  _id: string;
  agentId: string | { _id: string; name?: string };
  agentVersionId?: string | { _id: string; versionNumber: number; model?: string; changeNotes?: string };
  input: string;
  output?: string;
  status: string;
  createdAt?: string;
  completedAt?: string;
  error?: string;
};

type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  executionId?: string;
  status?: string;
};

function getAgentId(execution: Execution) {
  return typeof execution.agentId === "string"
    ? execution.agentId
    : execution.agentId?._id;
}

export default function ExecutionConversation() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { token } = useAuth();

  const [execution, setExecution] = useState<Execution | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [followUp, setFollowUp] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [agentName, setAgentName] = useState("AI Agent");

  // End conversation confirmation
  const [showEndConfirmation, setShowEndConfirmation] =
    useState(false);

  const storageKey = useMemo(
    () => `agentforge-thread-${id}`,
    [id]
  );

  /*
   * Load execution.
   */
  async function loadExecution(showLoader = true) {
    if (!token || !id) return;

    try {
      if (showLoader) {
        setLoading(true);
      }

      setError("");

      const response = await axios.get(
        `${API}/executions/${id}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      const data = response.data.data as Execution;

      setExecution(data);

      const stored = localStorage.getItem(storageKey);

      if (stored) {
        try {
          const storedMessages =
            JSON.parse(stored) as Message[];

          const updatedMessages = [...storedMessages];

          /*
           * When a tool action was waiting for approval, the
           * conversation may already contain the temporary
           * approval message for this execution.
           *
           * Once the execution is approved and completed,
           * replace that temporary message with the real
           * execution output instead of treating it as the
           * final answer.
           */
          const assistantIndex =
            updatedMessages.findIndex(
              (message) =>
                message.role === "assistant" &&
                message.executionId === data._id
            );

          if (data.output) {
            if (assistantIndex >= 0) {
              updatedMessages[assistantIndex] = {
                ...updatedMessages[assistantIndex],
                id: `${data._id}-assistant`,
                content: data.output,
                executionId: data._id,
                status: data.status,
              };
            } else {
              updatedMessages.push({
                id: `${data._id}-assistant`,
                role: "assistant",
                content: data.output,
                executionId: data._id,
                status: data.status,
              });
            }
          } else if (
            data.error &&
            data.status !== "WAITING_APPROVAL"
          ) {
            if (assistantIndex >= 0) {
              updatedMessages[assistantIndex] = {
                ...updatedMessages[assistantIndex],
                id: `${data._id}-assistant-error`,
                content: data.error,
                executionId: data._id,
                status: data.status,
              };
            } else {
              updatedMessages.push({
                id: `${data._id}-assistant-error`,
                role: "assistant",
                content: data.error,
                executionId: data._id,
                status: data.status,
              });
            }
          }

          setMessages(updatedMessages);
          localStorage.setItem(
            storageKey,
            JSON.stringify(updatedMessages)
          );
        } catch {
          localStorage.removeItem(storageKey);
        }
      } else {
        const initialMessages: Message[] = [
          {
            id: `${data._id}-user`,
            role: "user",
            content: data.input,
            executionId: data._id,
          },
        ];

        if (data.output) {
          initialMessages.push({
            id: `${data._id}-assistant`,
            role: "assistant",
            content: data.output,
            executionId: data._id,
            status: data.status,
          });
        } else if (data.error) {
          initialMessages.push({
            id: `${data._id}-assistant-error`,
            role: "assistant",
            content: data.error,
            executionId: data._id,
            status: data.status,
          });
        }

        setMessages(initialMessages);

        localStorage.setItem(
          storageKey,
          JSON.stringify(initialMessages)
        );
      }

      /*
       * Get agent name.
       */
      if (
        typeof data.agentId === "object" &&
        data.agentId?.name
      ) {
        setAgentName(data.agentId.name);
      } else {
        try {
          const agentResponse = await axios.get(
            `${API}/agents/${getAgentId(data)}`,
            {
              headers: {
                Authorization: `Bearer ${token}`,
              },
            }
          );

          setAgentName(
            agentResponse.data.data?.name || "AI Agent"
          );
        } catch {
          setAgentName("AI Agent");
        }
      }

      return data;
    } catch (err: any) {
      console.error(
        "Failed to load execution:",
        err
      );

      setError(
        err.response?.data?.message ||
          "Failed to load this execution."
      );
    } finally {
      if (showLoader) {
        setLoading(false);
      }
    }
  }

  /*
   * Load execution when page opens.
   */
  useEffect(() => {
    loadExecution();
  }, [id, token]);

  /*
   * Save conversation locally.
   */
  useEffect(() => {
    if (messages.length > 0) {
      localStorage.setItem(
        storageKey,
        JSON.stringify(messages)
      );
    }
  }, [messages, storageKey]);

  /*
   * Poll queued/running executions.
   */
  useEffect(() => {
    if (!execution) return;

    if (
      execution.status === "WAITING_APPROVAL" ||
      execution.status === "QUEUED" ||
      execution.status === "RUNNING"
    ) {
      const timer = window.setInterval(async () => {
        const latest = await loadExecution(false);

        if (
          latest &&
          latest.status !== "WAITING_APPROVAL" &&
          latest.status !== "QUEUED" &&
          latest.status !== "RUNNING"
        ) {
          window.clearInterval(timer);
        }
      }, 2500);

      return () => {
        window.clearInterval(timer);
      };
    }
  }, [execution?.status, id, token]);

  /*
   * Wait for a newly created follow-up execution.
   */
  async function waitForExecution(
    executionId: string
  ) {
    for (let attempt = 0; attempt < 120; attempt += 1) {
      await new Promise((resolve) =>
        window.setTimeout(resolve, 2500)
      );

      try {
        const response = await axios.get(
          `${API}/executions/${executionId}`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        );

        const latest =
          response.data.data as Execution;

        if (
          latest.status !== "QUEUED" &&
          latest.status !== "RUNNING"
        ) {
          return latest;
        }
      } catch (err) {
        console.error(
          "Polling follow-up execution failed:",
          err
        );
      }
    }

    throw new Error(
      "The follow-up is taking longer than expected. Refresh the page to check its status."
    );
  }

  /*
   * Send follow-up question.
   */
  async function submitFollowUp(
    event?: FormEvent,
    suggestedPrompt?: string
  ) {
    event?.preventDefault();

    const prompt = (
      suggestedPrompt ?? followUp
    ).trim();

    if (!token || !execution || !prompt) {
      return;
    }

    const agentId = getAgentId(execution);

    if (!agentId) {
      setError("Agent information is missing.");
      return;
    }

    try {
      setSending(true);
      setError("");

      /*
       * Build conversation history.
       */
      const historyText = messages
        .map(
          (message) =>
            `${
              message.role === "user"
                ? "USER"
                : "ASSISTANT"
            }:\n${message.content}`
        )
        .join("\n\n");

      /*
       * Send previous conversation + new question
       * to the existing execution API.
       */
      const contextualInput = `You are continuing an existing conversation with the user.

Conversation so far:

${historyText}

New user follow-up:

${prompt}

Answer the new follow-up directly.

Use the previous conversation for context.

Do not repeat the entire conversation unless necessary.`;

      /*
       * Immediately show user's message.
       */
      const optimisticUser: Message = {
        id: `user-${Date.now()}`,
        role: "user",
        content: prompt,
      };

      setMessages((current) => [
        ...current,
        optimisticUser,
      ]);

      setFollowUp("");

      /*
       * Create a new execution.
       */
      const response = await axios.post(
        `${API}/executions`,
        {
          agentId,
          input: contextualInput,
        },
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      /*
       * Get newly created execution ID.
       */
      const newExecutionId =
        response.data?.data?._id ||
        response.data?.execution?._id ||
        response.data?.executionId;

      if (!newExecutionId) {
        throw new Error(
          "Follow-up was queued but no execution ID was returned."
        );
      }

      /*
       * Wait until worker finishes.
       */
      const completed =
        await waitForExecution(
          newExecutionId
        );

      /*
       * Add AI response to conversation.
       */
      const assistantMessage: Message = {
        id: `assistant-${newExecutionId}`,
        role: "assistant",
        content:
          completed.output ||
          completed.error ||
          "The agent completed without a response.",
        executionId: newExecutionId,
        status: completed.status,
      };

      setMessages((current) => [
        ...current,
        assistantMessage,
      ]);

      /*
       * Make newest execution the active execution.
       */
      setExecution(completed);
    } catch (err: any) {
      console.error(
        "Failed to send follow-up:",
        err
      );

      setError(
        err.response?.data?.message ||
          err.message ||
          "Failed to send follow-up."
      );
    } finally {
      setSending(false);
    }
  }

  /*
   * Clear conversation thread.
   */
  function clearThread() {
    localStorage.removeItem(storageKey);

    if (!execution) return;

    const initialMessages: Message[] = [
      {
        id: `${execution._id}-user`,
        role: "user",
        content: execution.input,
        executionId: execution._id,
      },
    ];

    if (execution.output) {
      initialMessages.push({
        id: `${execution._id}-assistant`,
        role: "assistant",
        content: execution.output,
        executionId: execution._id,
        status: execution.status,
      });
    }

    setMessages(initialMessages);
  }

  /*
   * Open end conversation confirmation.
   */
  function openEndConfirmation() {
    if (sending) return;

    setShowEndConfirmation(true);
  }

  /*
   * Close end conversation confirmation.
   */
  function cancelEndConversation() {
    setShowEndConfirmation(false);
  }

  /*
   * End conversation and return to Execution History.
   */
  function endConversation() {
    setShowEndConfirmation(false);
    navigate("/executions");
  }

  /*
   * Loading state.
   */
  if (loading) {
    return (
      <div className="auth-page">
        <p className="muted">
          Loading execution...
        </p>
      </div>
    );
  }

  /*
   * Execution not found.
   */
  if (!execution) {
    return (
      <div className="auth-page">
        <p className="error-message">
          {error || "Execution not found."}
        </p>

        <Link to="/executions">
          Back to Executions
        </Link>
      </div>
    );
  }

  const latestStatus =
    execution.status || "UNKNOWN";

  return (
    <div className="app">

      {/* ================= SIDEBAR ================= */}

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

          <Link
            className="active"
            to="/executions"
          >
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

      {/* ================= MAIN ================= */}

      <main className="main execution-conversation-page">

        {/* ================= TOP BAR ================= */}

        <div className="conversation-topbar">

          <div>

            <Link
              to="/executions"
              className="back-link"
            >
              ← Back to Executions
            </Link>

            <p className="eyebrow">
              AGENT CONVERSATION
            </p>

            <h1>
              {agentName}
            </h1>

            <p className="muted">
              Continue this execution without
              returning to Agent Handling.
            </p>

          </div>

          <div className="conversation-actions">

            <span
              className={`execution-status status-${latestStatus
                .toLowerCase()
                .replaceAll("_", "-")}`}
            >
              {latestStatus}
            </span>

            {execution.agentVersionId && typeof execution.agentVersionId === "object" && (
              <Link
                className="execution-version-badge"
                to={`/agents/${getAgentId(execution)}`}
                title={execution.agentVersionId.changeNotes || "Pinned agent configuration"}
              >
                V{execution.agentVersionId.versionNumber}
              </Link>
            )}

            <button
              type="button"
              className="secondary-button"
              onClick={clearThread}
              disabled={sending}
            >
              Clear Thread
            </button>

          </div>

        </div>

        {/* ================= ERROR ================= */}

        {error && (
          <div className="error-message">
            {error}
          </div>
        )}

        {/* ================= CONVERSATION ================= */}

        <section className="conversation-panel">

          {/* HEADER */}

          <div className="conversation-header">

            <div>

              <strong>
                💬 Execution Conversation
              </strong>

              <span className="muted">
                Stateful follow-up experience
              </span>

            </div>

            <span className="conversation-count">
              {messages.length} messages
            </span>

          </div>

          {/* MESSAGES */}

          <div className="conversation-messages">

            {messages.map((message) => (

              <div
                key={message.id}
                className={`chat-message ${
                  message.role === "user"
                    ? "chat-user"
                    : "chat-assistant"
                }`}
              >

                <div className="chat-avatar">

                  {message.role === "user"
                    ? "You"
                    : "AI"}

                </div>

                <div className="chat-bubble">

                  <div className="chat-role">

                    {message.role === "user"
                      ? "You"
                      : agentName}

                  </div>

                  <div className="chat-content">
                    {message.content}
                  </div>

                  {message.status && (

                    <div className="chat-meta">

                      Execution:{" "}
                      {message.status}

                    </div>

                  )}

                </div>

              </div>

            ))}

            {/* THINKING INDICATOR */}

            {sending && (

              <div className="chat-message chat-assistant">

                <div className="chat-avatar">
                  AI
                </div>

                <div className="chat-bubble">

                  <div className="chat-role">
                    {agentName}
                  </div>

                  <div className="typing-indicator">

                    <span />
                    <span />
                    <span />

                    <em>
                      Thinking...
                    </em>

                  </div>

                </div>

              </div>

            )}

          </div>

          {/* ================= SUGGESTED FOLLOW UPS ================= */}

          {execution.status === "COMPLETED" &&
            messages.some(
              (message) =>
                message.role === "assistant" &&
                Boolean(message.content.trim())
            ) && (
              <div className="suggested-followups">

            <div className="suggested-title">
              Continue with this answer
            </div>

            <div className="suggested-actions">

              <button
                type="button"
                onClick={() =>
                  submitFollowUp(
                    undefined,
                    "Explain your previous answer in more detail with clear examples."
                  )
                }
                disabled={sending}
              >
                ✨ Explain in more detail
              </button>

              <button
                type="button"
                onClick={() =>
                  submitFollowUp(
                    undefined,
                    "Give me a practical step-by-step plan based on your previous answer."
                  )
                }
                disabled={sending}
              >
                📋 Give me a step-by-step plan
              </button>

              <button
                type="button"
                onClick={() =>
                  submitFollowUp(
                    undefined,
                    "Give me a few practical examples based on your previous answer."
                  )
                }
                disabled={sending}
              >
                💡 Give me examples
              </button>

              <button
                type="button"
                onClick={() =>
                  submitFollowUp(
                    undefined,
                    "Rewrite your previous answer in very simple language."
                  )
                }
                disabled={sending}
              >
                🧠 Make it easier
              </button>

            </div>

            {/* ================= END CONVERSATION ================= */}

            <div className="end-conversation-section">

              <button
                type="button"
                className="end-conversation-button"
                onClick={openEndConfirmation}
                disabled={sending}
              >
                ✓ I'm satisfied — End conversation
              </button>

            </div>

              </div>
            )}

          {execution.status === "WAITING_APPROVAL" && (
            <div className="suggested-followups">
              <div className="suggested-title">
                This action is waiting for human approval.
              </div>

              <div className="suggested-actions">
                <Link
                  to="/approvals"
                  className="approval-chat-link"
                >
                  Review approval request →
                </Link>
              </div>
            </div>
          )}

          {(execution.status === "QUEUED" ||
            execution.status === "RUNNING") && (
            <div className="suggested-followups">
              <div className="suggested-title">
                The agent is preparing your answer...
              </div>
            </div>
          )}

          {/* ================= FOLLOW UP INPUT ================= */}

          <form
            className="followup-composer"
            onSubmit={submitFollowUp}
          >

            <div className="followup-input-wrap">

              <textarea
                value={followUp}
                onChange={(event) =>
                  setFollowUp(
                    event.target.value
                  )
                }
                placeholder="Ask a follow-up question..."
                rows={3}
                disabled={sending}
              />

              <div className="followup-footer">

                <span className="muted">
                  The agent will use the previous
                  conversation for context.
                </span>

                <button
                  type="submit"
                  className="create-agent-button"
                  disabled={
                    sending ||
                    !followUp.trim()
                  }
                >
                  {sending
                    ? "Thinking..."
                    : "Send →"}
                </button>

              </div>

            </div>

          </form>

        </section>

        {/* ================= END CONVERSATION CONFIRMATION ================= */}

        {showEndConfirmation && (

          <div
            className="end-conversation-overlay"
            role="dialog"
            aria-modal="true"
            aria-labelledby="end-conversation-title"
          >

            <div className="end-conversation-modal">

              <div className="end-conversation-icon">
                ✓
              </div>

              <h2 id="end-conversation-title">
                End this conversation?
              </h2>

              <p>
                Your conversation and executions
                will remain available in Execution
                History.
              </p>

              <div className="end-conversation-actions">

                <button
                  type="button"
                  className="secondary-button"
                  onClick={cancelEndConversation}
                >
                  Cancel
                </button>

                <button
                  type="button"
                  className="end-confirm-button"
                  onClick={endConversation}
                >
                  End Conversation
                </button>

              </div>

            </div>

          </div>

        )}

        {/* ================= EXECUTION INFO ================= */}

        <section className="conversation-info">

          <div>

            <span>
              Original Execution
            </span>

            <strong>
              {execution._id}
            </strong>

          </div>

          <div>

            <span>
              Agent
            </span>

            <strong>
              {agentName}
            </strong>

          </div>

          <div>

            <span>
              Model
            </span>

            <strong>
              qwen3:1.7b
            </strong>

          </div>

        </section>

      </main>

    </div>
  );
}