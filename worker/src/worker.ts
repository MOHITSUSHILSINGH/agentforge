import "dotenv/config";
import { Worker } from "bullmq";
import { createServer } from "node:http";
import mongoose from "mongoose";
import Tool from "./models/Tool";
import Execution from "./models/Execution";
import AgentVersion from "./models/AgentVersion";
import { Agent } from "./models/Agent";
import {
  searchAgentKnowledge,
  formatKnowledgeContext,
} from "./services/knowledgeSearch.service";


/*
 * AuditLog is defined here using the worker's own Mongoose instance.
 * This is important because importing the server model would use the
 * server package's separate Mongoose installation/connection, which can
 * leave audit writes buffering in the worker.
 */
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

type AuditRiskLevel = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

const auditLogSchema = new mongoose.Schema(
  {
    eventType: {
      type: String,
      enum: [
        "EXECUTION_STARTED",
        "TOOL_SELECTED",
        "TOOL_ALLOWED",
        "TOOL_BLOCKED",
        "APPROVAL_REQUESTED",
        "APPROVAL_GRANTED",
        "APPROVAL_REJECTED",
        "TOOL_EXECUTED",
        "TOOL_FAILED",
        "RAG_SEARCHED",
        "EXECUTION_COMPLETED",
        "EXECUTION_FAILED",
      ],
      required: true,
      index: true,
    },
    outcome: {
      type: String,
      enum: ["SUCCESS", "BLOCKED", "PENDING", "FAILED", "INFO"],
      required: true,
      index: true,
    },
    executionId: { type: mongoose.Schema.Types.ObjectId, ref: "Execution", index: true },
    agentId: { type: mongoose.Schema.Types.ObjectId, ref: "Agent", index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", index: true },
    toolId: { type: mongoose.Schema.Types.ObjectId, ref: "Tool", index: true },
    agentName: { type: String, trim: true },
    toolName: { type: String, trim: true },
    action: { type: String, trim: true },
    riskLevel: { type: String, enum: ["LOW", "MEDIUM", "HIGH", "CRITICAL"] },
    requiresApproval: { type: Boolean },
    inputSummary: { type: String, maxlength: 4000 },
    decisionReason: { type: String, maxlength: 2000 },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

auditLogSchema.index({ createdAt: -1 });
auditLogSchema.index({ executionId: 1, createdAt: -1 });
auditLogSchema.index({ agentId: 1, createdAt: -1 });

const AuditLog =
  mongoose.models.AuditLog ||
  mongoose.model("AuditLog", auditLogSchema);

/*
 * =========================================================
 * WORKER-LOCAL APPROVAL REQUEST MODEL
 * =========================================================
 *
 * The worker has its own Mongoose connection. Keeping a local schema
 * avoids importing the server model package into the worker process.
 */
const approvalRequestSchema = new mongoose.Schema(
  {
    executionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Execution",
      required: true,
      index: true,
    },
    agentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Agent",
      required: true,
      index: true,
    },
    toolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Tool",
      required: true,
      index: true,
    },
    requestedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
    status: {
      type: String,
      enum: ["PENDING", "APPROVED", "REJECTED", "CANCELLED"],
      default: "PENDING",
      index: true,
    },
    riskLevel: {
      type: String,
      enum: ["LOW", "MEDIUM", "HIGH", "CRITICAL"],
      required: true,
    },
    toolName: {
      type: String,
      required: true,
      trim: true,
    },
    agentName: {
      type: String,
      required: true,
      trim: true,
    },
    inputSummary: {
      type: String,
      required: true,
      maxlength: 4000,
    },
    decisionReason: {
      type: String,
      required: true,
      maxlength: 2000,
    },
    reviewComment: {
      type: String,
      default: "",
      maxlength: 2000,
    },
    reviewedAt: {
      type: Date,
    },
    consumedAt: {
      type: Date,
    },
  },
  { timestamps: true }
);

approvalRequestSchema.index({ status: 1, createdAt: -1 });
approvalRequestSchema.index({ executionId: 1, status: 1 });

const ApprovalRequest =
  mongoose.models.ApprovalRequest ||
  mongoose.model("ApprovalRequest", approvalRequestSchema);


type PolicyRiskLevel = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
type PolicyDecision = "ALLOW" | "REQUIRE_APPROVAL" | "BLOCK";

interface PolicyEvaluation {
  decision: PolicyDecision;
  riskLevel: PolicyRiskLevel;
  requiresApproval: boolean;
  reason: string;
}

function normalizePolicyRisk(value: unknown): PolicyRiskLevel {
  if (
    value === "LOW" ||
    value === "MEDIUM" ||
    value === "HIGH" ||
    value === "CRITICAL"
  ) {
    return value;
  }

  return "LOW";
}

function evaluateToolPolicy(tool: {
  status: string;
  riskLevel: unknown;
  requiresApproval?: boolean;
}): PolicyEvaluation {
  if (tool.status !== "ACTIVE") {
    return {
      decision: "BLOCK",
      riskLevel: normalizePolicyRisk(tool.riskLevel),
      requiresApproval: false,
      reason: "Tool is disabled and cannot be executed.",
    };
  }

  const riskLevel = normalizePolicyRisk(tool.riskLevel);
  const explicitApproval = Boolean(tool.requiresApproval);

  if (riskLevel === "CRITICAL") {
    return {
      decision: "REQUIRE_APPROVAL",
      riskLevel,
      requiresApproval: true,
      reason: "Critical-risk tools require explicit human approval.",
    };
  }

  if (riskLevel === "HIGH") {
    return {
      decision: "REQUIRE_APPROVAL",
      riskLevel,
      requiresApproval: true,
      reason: "High-risk tools require explicit human approval.",
    };
  }

  if (explicitApproval) {
    return {
      decision: "REQUIRE_APPROVAL",
      riskLevel,
      requiresApproval: true,
      reason: "Tool configuration requires human approval before execution.",
    };
  }

  return {
    decision: "ALLOW",
    riskLevel,
    requiresApproval: false,
    reason: `${riskLevel}-risk active tool is allowed by the current policy.`,
  };
}

const MONGODB_URI = process.env.MONGODB_URI as string;

const REDIS_URL =
  process.env.REDIS_URL || "redis://localhost:6379";

const OLLAMA_URL =
  process.env.OLLAMA_URL || "http://localhost:11434";

const TAVILY_API_KEY =
  process.env.TAVILY_API_KEY?.trim() || "";

const TAVILY_API_URL =
  process.env.TAVILY_API_URL || "https://api.tavily.com/search";

/*
 * =========================================================
 * AI MODEL CONFIGURATION
 * =========================================================
 */

const PRIMARY_MODEL =
  process.env.OLLAMA_PRIMARY_MODEL || "gemma3:1b";

const FALLBACK_MODEL =
  process.env.OLLAMA_FALLBACK_MODEL || "qwen3:1.7b";

const COST_CURRENCY =
  process.env.COST_CURRENCY || "USD";

const MODEL_COSTS = (() => {
  try {
    const value = process.env.MODEL_COSTS_JSON;
    return value ? JSON.parse(value) : {};
  } catch {
    console.warn("MODEL_COSTS_JSON is invalid; using zero-cost defaults.");
    return {};
  }
})();

function getModelPricing(model: string) {
  const configured = MODEL_COSTS[model];
  const inputCostPerMillion = configured?.inputCostPerMillion ?? 0;
  const outputCostPerMillion = configured?.outputCostPerMillion ?? 0;

  return {
    model,
    inputCostPerMillion,
    outputCostPerMillion,
    currency: COST_CURRENCY,
  };
}

function calculateEstimatedCost(
  model: string,
  promptTokens: number | undefined,
  completionTokens: number | undefined
) {
  if (!promptTokens && !completionTokens) return 0;

  const pricing = getModelPricing(model);
  const inputCost =
    ((promptTokens ?? 0) / 1_000_000) * pricing.inputCostPerMillion;
  const outputCost =
    ((completionTokens ?? 0) / 1_000_000) * pricing.outputCostPerMillion;

  return Math.round((inputCost + outputCost) * 1000000) / 1000000;
}

if (!MONGODB_URI) {
  throw new Error("MONGODB_URI is not defined");
}

/*
 * =========================================================
 * OLLAMA EXECUTION FUNCTION
 * =========================================================
 */

async function generateWithOllama(
  model: string,
  instructions: string,
  input: string,
  temperature: number
): Promise<{
  output: string;
  promptTokens?: number;
  completionTokens?: number;
}> {
  console.log(`Trying Ollama model: ${model}`);

  const ollamaResponse = await fetch(
    `${OLLAMA_URL}/api/chat`,
    {
      method: "POST",

      headers: {
        "Content-Type": "application/json",
      },

      body: JSON.stringify({
        model,

        messages: [
          {
            role: "system",
            content: instructions,
          },

          {
            role: "user",
            content: input,
          },
        ],

        stream: false,

        options: {
          temperature,
        },
      }),
    }
  );

  if (!ollamaResponse.ok) {
    const errorText =
      await ollamaResponse.text();

    throw new Error(
      `Ollama request failed for ${model} (${ollamaResponse.status}): ${errorText}`
    );
  }

  const data =
    (await ollamaResponse.json()) as {
      message?: {
        content?: string;
      };
      prompt_eval_count?: number;
      eval_count?: number;
    };

  const output =
    data.message?.content?.trim();

  if (!output) {
    throw new Error(
      `Ollama model ${model} returned an empty response`
    );
  }

  return {
    output,
    promptTokens: data.prompt_eval_count,
    completionTokens: data.eval_count,
  };
}

/*
 * =========================================================
 * TOOL TYPES
 * =========================================================
 */

type AgentTool = {
  _id: string;
  name: string;
  description?: string;
  type?: string;
  endpoint?: string;
  method?: string;
  status?: string;
  requiresApproval?: boolean;
  riskLevel?: string;
};

/*
 * =========================================================
 * TOOL HELPERS
 * =========================================================
 */

/**
 * Detect whether the user is asking for weather information.
 */
function isWeatherRequest(
  input: string
): boolean {
  return /\b(weather|temperature|forecast|climate|rain|humidity)\b/i.test(
    input
  );
}

/**
 * Extract a city from prompts such as:
 *
 * "What is the current weather in Delhi?"
 * "temperature in Mumbai"
 * "Give me the forecast for London"
 */
function extractCity(
  input: string
): string | null {
  const match = input.match(
    /\b(?:weather|temperature|forecast|climate)\s+(?:in|at|for|of)\s+([A-Za-z][A-Za-z .'-]*?)(?:[?!.,]|$)/i
  );

  if (!match?.[1]) {
    return null;
  }

  return match[1].trim();
}

/**
 * Replace {city} in a configured tool endpoint.
 *
 * Example:
 * https://wttr.in/{city}?format=j1
 */
function buildToolEndpoint(
  endpoint: string,
  city: string | null
): string {
  if (!city) {
    return endpoint;
  }

  return endpoint.replace(
    /\{city\}/gi,
    encodeURIComponent(city)
  );
}

/**
 * Validate an outbound tool URL.
 */
function validateToolUrl(
  endpoint: string
): URL {
  let url: URL;

  try {
    url = new URL(endpoint);
  } catch {
    throw new Error(
      "Tool endpoint is not a valid URL"
    );
  }

  if (url.protocol !== "https:") {
    throw new Error(
      "Tool execution currently requires an HTTPS endpoint"
    );
  }

  const hostname =
    url.hostname.toLowerCase();

  const blockedHosts = [
    "localhost",
    "127.0.0.1",
    "0.0.0.0",
    "::1",
  ];

  if (blockedHosts.includes(hostname)) {
    throw new Error(
      "Tool execution to local addresses is blocked"
    );
  }

  /*
   * Block common private IPv4 ranges.
   */
  if (
    hostname.startsWith("10.") ||
    hostname.startsWith("192.168.") ||
    hostname.startsWith("172.16.") ||
    hostname.startsWith("172.17.") ||
    hostname.startsWith("172.18.") ||
    hostname.startsWith("172.19.") ||
    hostname.startsWith("172.20.") ||
    hostname.startsWith("172.21.") ||
    hostname.startsWith("172.22.") ||
    hostname.startsWith("172.23.") ||
    hostname.startsWith("172.24.") ||
    hostname.startsWith("172.25.") ||
    hostname.startsWith("172.26.") ||
    hostname.startsWith("172.27.") ||
    hostname.startsWith("172.28.") ||
    hostname.startsWith("172.29.") ||
    hostname.startsWith("172.30.") ||
    hostname.startsWith("172.31.")
  ) {
    throw new Error(
      "Tool execution to private network addresses is blocked"
    );
  }

  return url;
}

/*
 * =========================================================
 * RUNTIME HELPERS
 * =========================================================
 */

function normalizeUserInput(input: unknown): string {
  return typeof input === "string" ? input.trim() : "";
}

/*
 * =========================================================
 * WORKFLOW RUNTIME CONTEXT
 * =========================================================
 *
 * Workflow executions are routed through the same BullMQ worker as
 * standalone agent executions. The workflow controller already writes
 * the workflow name, current step and step role into the execution input.
 * We extract that metadata here so the worker can enforce workflow roles
 * at the SYSTEM prompt level instead of relying on a user-message hint.
 */
type WorkflowRuntimeContext = {
  isWorkflow: boolean;
  stepNumber: number | null;
  stepRole: string;
};

function extractWorkflowRuntimeContext(
  input: string
): WorkflowRuntimeContext {
  const isWorkflow =
    /(?:^|\n)WORKFLOW:\s*.+/i.test(input) &&
    /(?:^|\n)CURRENT STEP:\s*\d+/i.test(input);

  if (!isWorkflow) {
    return {
      isWorkflow: false,
      stepNumber: null,
      stepRole: "",
    };
  }

  const stepMatch = input.match(
    /(?:^|\n)CURRENT STEP:\s*(\d+)/i
  );

  const roleMatch = input.match(
    /(?:^|\n)STEP ROLE:\s*([^\n]+)/i
  );

  const parsedStep = stepMatch?.[1]
    ? Number(stepMatch[1])
    : NaN;

  return {
    isWorkflow: true,
    stepNumber: Number.isFinite(parsedStep)
      ? parsedStep
      : null,
    stepRole: roleMatch?.[1]?.trim() || "",
  };
}

function getWorkflowSystemOverride(
  context: WorkflowRuntimeContext
): string {
  if (!context.isWorkflow) {
    return "";
  }

  if (context.stepNumber === 1) {
    return `

=========================================================
WORKFLOW EXECUTION OVERRIDE — STEP 1
=========================================================

This execution is Step 1 of a multi-agent workflow.
Your responsibility is CUSTOMER REQUEST ANALYSIS only.

HIGHEST-PRIORITY RULES FOR THIS STEP:
- Do NOT answer the original customer question directly.
- Do NOT provide the final customer-facing response.
- Do NOT use or invent live/external facts.
- Do NOT state weather values, prices, statuses, or other requested facts as though you retrieved them.
- Analyze what the customer is asking instead.
- Identify the customer's intent and the information/action required for the next step.
- Clearly identify missing information or dependencies.

REQUIRED OUTPUT FORMAT:
1. Main request
2. Customer intent
3. Information needed
4. Missing information / constraints

Return an internal analysis for the next workflow step.
These workflow-specific rules override the general instruction to answer the user directly and override conflicting agent-level response instructions for this execution.
`;
  }

  if (context.stepNumber === 2) {
    return `

=========================================================
WORKFLOW EXECUTION OVERRIDE — STEP 2
=========================================================

This execution is Step 2 of a multi-agent workflow.
Your responsibility is INVESTIGATION only.

HIGHEST-PRIORITY RULES FOR THIS STEP:
- Do NOT provide the final customer-facing answer.
- Do NOT simply answer the original request.
- Use the explicitly configured tool when it is required.
- Treat successful tool output as verified evidence.
- Clearly separate evidence/tool results from assumptions.
- Report what was investigated and what was found.

REQUIRED OUTPUT FORMAT:
1. Investigation performed
2. Verified evidence / tool result
3. Important findings
4. Limitations / missing information

Return an internal investigation report for Step 3.
These workflow-specific rules override the general instruction to answer the user directly for this execution.
`;
  }

  if (context.stepNumber === 3) {
    return `

=========================================================
WORKFLOW EXECUTION OVERRIDE — STEP 3
=========================================================

This execution is the FINAL step of a multi-agent workflow.
Your responsibility is FINAL RESOLUTION only.

HIGHEST-PRIORITY RULES FOR THIS STEP:
- Use the original request plus the analysis and investigation context.
- Synthesize the information; do not merely copy the previous step.
- Return a clear, professional customer-facing response.
- Do not mention internal workflow steps, governance, tool routing, or agent coordination.
- Do not invent unsupported facts.

Return only the final customer-facing resolution.
`;
  }

  return `

WORKFLOW EXECUTION OVERRIDE

This is a workflow step. Follow the explicit step role and do not skip ahead to the final customer-facing response.
`;
}

/**
 * ExecutionConversation may send the entire conversation to the worker.
 * Tool selection and deterministic runtime checks must use ONLY the
 * latest user follow-up, otherwise words from older messages can
 * accidentally trigger a tool.
 */
function extractCurrentUserRequest(input: string): string {
  const normalized = normalizeUserInput(input);

  const match = normalized.match(
    /(?:^|\n)\s*New user follow-up:\s*([\s\S]*?)(?:\n\s*Answer the new follow-up directly\.|\n\s*Use the previous conversation for context\.|\n\s*Do not repeat the entire conversation unless necessary\.|$)/i
  );

  if (match?.[1]?.trim()) {
    return match[1].trim();
  }

  // Safety fallback for clients that send the wrapper differently.
  const fallback = normalized
    .replace(
      /\n\s*Answer the new follow-up directly\.[\s\S]*$/i,
      ""
    )
    .replace(
      /\n\s*Use the previous conversation for context\.[\s\S]*$/i,
      ""
    )
    .replace(
      /\n\s*Do not repeat the entire conversation unless necessary\.[\s\S]*$/i,
      ""
    )
    .trim();

  return fallback || normalized;
}

function getIndiaDateTime(): { date: string; time: string; full: string } {
  const now = new Date();
  const dateFormatter = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "full",
  });
  const timeFormatter = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    timeStyle: "long",
  });
  const fullFormatter = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "full",
    timeStyle: "long",
  });

  return {
    date: dateFormatter.format(now),
    time: timeFormatter.format(now),
    full: fullFormatter.format(now),
  };
}

function getDeterministicRuntimeAnswer(input: string): string | null {
  const text = normalizeUserInput(input).toLowerCase();

  const dateRequest =
    /\b(today(?:'s|s)?\s+date|date\s+today|what(?:\s+is|'s)?\s+(?:the\s+)?date(?:\s+today)?|what(?:\s+is|'s)?\s+today(?:'s|s)?\s+date|tell me (?:the )?date today|can you tell me (?:the )?date today)\b/i.test(text);

  const timeRequest =
    /\b(current\s+time|time\s+now|what(?:\s+is|'s)?\s+(?:the\s+)?time(?:\s+now|\s+currently)?|tell me (?:the )?time|what time is it)\b/i.test(text);

  const runtime = getIndiaDateTime();

  if (dateRequest && !/\bweather|temperature\b/i.test(text)) {
    return `Today is ${runtime.date}.`;
  }

  if (timeRequest && !/\bweather|temperature\b/i.test(text)) {
    return `The current time in India is ${runtime.time}.`;
  }

  return null;
}

/*
 * =========================================================
 * API TOOL EXECUTOR
 * =========================================================
 */

async function executeApiTool(
  tool: AgentTool,
  userInput: string,
  approvedByHuman = false
): Promise<string> {
  /*
   * Tool must be active.
   */
  if (tool.status !== "ACTIVE") {
    throw new Error(
      `Tool "${tool.name}" is disabled`
    );
  }

  /*
   * Human approval check.
   */
  if (
    tool.requiresApproval &&
    !approvedByHuman
  ) {
    throw new Error(
      `Tool "${tool.name}" requires human approval before execution`
    );
  }

  /*
   * Risk check.
   */
  const riskLevel =
    tool.riskLevel || "LOW";

  if (
    (riskLevel === "HIGH" ||
      riskLevel === "CRITICAL") &&
    !approvedByHuman
  ) {
    throw new Error(
      `Tool "${tool.name}" is ${riskLevel} risk and requires approval`
    );
  }

  /*
   * Current runtime supports API tools.
   */
  if (
    tool.type &&
    tool.type !== "API"
  ) {
    throw new Error(
      `Tool type "${tool.type}" is not supported by the current runtime executor`
    );
  }

  /*
   * Extract city from user request.
   */
  const city =
    extractCity(userInput);

  /*
   * Use configured endpoint.
   *
   * Example:
   * https://wttr.in/{city}?format=j1
   */
  const configuredEndpoint =
    tool.endpoint?.trim() ||
    "https://wttr.in/{city}?format=j1";

  if (/\{city\}/i.test(configuredEndpoint) && !city) {
    throw new Error(
      `Tool "${tool.name}" requires a city in the user's request`
    );
  }

  /*
   * Replace {city}.
   */
  const endpoint =
    buildToolEndpoint(
      configuredEndpoint,
      city
    );

  /*
   * Validate URL.
   */
  const url =
    validateToolUrl(endpoint);

  /*
   * Get HTTP method.
   */
  const method =
    (
      tool.method || "GET"
    ).toUpperCase();

  /*
   * Current runtime supports GET.
   */
  if (method !== "GET") {
    throw new Error(
      `The first runtime version supports GET API tools. "${method}" is not supported yet`
    );
  }

  console.log(
    `Executing tool "${tool.name}" → ${url.toString()}`
  );

  /*
   * Execute API request.
   */
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  let response: Response;

  try {
    response = await fetch(url.toString(), {
      method: "GET",
      headers: {
        Accept: "application/json, text/plain, */*",
      },
      signal: controller.signal,
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error(`Tool "${tool.name}" timed out after 15 seconds`);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }

  /*
   * Read API response.
   */
  const responseText =
    await response.text();

  /*
   * Check HTTP status.
   */
  if (!response.ok) {
    throw new Error(
      `Tool "${tool.name}" returned HTTP ${response.status}: ${responseText.slice(
        0,
        1000
      )}`
    );
  }

  /*
   * Normalize Weather API output before sending it
   * to the local LLM.
   *
   * wttr.in returns a large JSON document. Sending
   * that raw JSON to a small local model can cause it
   * to ignore the actual values and produce a generic
   * response. Extract the useful current-weather facts
   * into a compact, explicit tool result instead.
   */
  if (
    tool.name.toLowerCase().includes("weather") ||
    tool.description?.toLowerCase().includes("weather")
  ) {
    try {
      const weatherData = JSON.parse(responseText) as any;

      const current = weatherData?.current_condition?.[0];
      const nearestArea =
        weatherData?.nearest_area?.[0];

      if (current) {
        const locationName =
          nearestArea?.areaName?.[0]?.value ||
          city ||
          "requested location";

        const country =
          nearestArea?.country?.[0]?.value || "";

        const temperatureC =
          current?.temp_C ?? "unknown";

        const feelsLikeC =
          current?.FeelsLikeC ?? "unknown";

        const condition =
          current?.weatherDesc?.[0]?.value ||
          "unknown";

        const humidity =
          current?.humidity ?? "unknown";

        const windKmph =
          current?.windspeedKmph ?? "unknown";

        const visibilityKm =
          current?.visibility ?? "unknown";

        const pressureMb =
          current?.pressure ?? "unknown";

        return [
          "LIVE WEATHER TOOL RESULT",
          `Location: ${locationName}${country ? `, ${country}` : ""}`,
          `Temperature: ${temperatureC} °C`,
          `Feels like: ${feelsLikeC} °C`,
          `Condition: ${condition}`,
          `Humidity: ${humidity}%`,
          `Wind speed: ${windKmph} km/h`,
          `Visibility: ${visibilityKm} km`,
          `Pressure: ${pressureMb} mb`,
          "",
          "These values came directly from the Weather API.",
          "Use these values to answer the user's weather question.",
        ].join("\n");
      }
    } catch {
      // If the tool does not return JSON, preserve its
      // response so other API tools can still work.
    }
  }

  /*
   * Keep non-weather tool output reasonably small before
   * sending it to the local LLM.
   */
  return responseText.slice(
    0,
    12000
  );
}

/*
 * =========================================================
 * TAVILY WEB SEARCH
 * =========================================================
 *
 * Built-in live web search for current/recent questions.
 * The API key stays server-side in worker/.env.
 */

function isNewsOrRecentRequest(input: string): boolean {
  return /\b(latest|breaking|news|recent|recently|today|yesterday|this week|this month|update|updates|happened|what happened|current status|new development|developments)\b/i.test(
    input
  );
}

function isWebSearchRequest(input: string): boolean {
  const normalized = normalizeRouterText(input);

  if (
    /\b(search the web|search online|web search|google|look online|look it up online|find online|browse the web|browse online)\b/i.test(
      normalized
    )
  ) {
    return true;
  }

  if (isNewsOrRecentRequest(normalized)) {
    return true;
  }

  // Questions about a named event/person/topic with a recent-information
  // framing should also use live search.
  return /\b(what happened|what's happening|whats happening|what is happening|what are the latest|latest developments)\b/i.test(
    normalized
  );
}

async function executeTavilySearch(
  userInput: string
): Promise<string> {
  if (!TAVILY_API_KEY) {
    throw new Error(
      "TAVILY_API_KEY is not configured in worker/.env"
    );
  }

  const query = userInput.trim();

  if (!query) {
    throw new Error("Web search query is empty");
  }

  const newsSearch = /\b(news|breaking|today|yesterday|this week|recent|latest|what happened|happening)\b/i.test(
    query
  );

  const body: Record<string, unknown> = {
    query,
    search_depth: "basic",
    topic: newsSearch ? "news" : "general",
    max_results: 5,
    include_answer: false,
    include_raw_content: false,
  };

  if (newsSearch) {
    body.days = 7;
  }

  console.log(
    `Executing Tavily web search: ${query}`
  );

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);

  let response: Response;

  try {
    response = await fetch(TAVILY_API_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${TAVILY_API_KEY}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error("Tavily web search timed out after 20 seconds");
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }

  const responseText = await response.text();

  if (!response.ok) {
    throw new Error(
      `Tavily returned HTTP ${response.status}: ${responseText.slice(0, 1000)}`
    );
  }

  let data: any;

  try {
    data = JSON.parse(responseText);
  } catch {
    throw new Error("Tavily returned an invalid JSON response");
  }

  const results = Array.isArray(data?.results)
    ? data.results
    : [];

  if (!results.length) {
    return [
      "LIVE WEB SEARCH RESULT",
      `Query: ${query}`,
      "No web results were returned.",
    ].join("\n");
  }

  const formattedResults = results
    .slice(0, 5)
    .map((result: any, index: number) => {
      const title =
        typeof result?.title === "string"
          ? result.title.trim()
          : "Untitled source";

      const url =
        typeof result?.url === "string"
          ? result.url.trim()
          : "";

      const content =
        typeof result?.content === "string"
          ? result.content.trim()
          : "";

      const score =
        typeof result?.score === "number"
          ? result.score.toFixed(3)
          : "unknown";

      return [
        `SOURCE ${index + 1}`,
        `Title: ${title}`,
        `URL: ${url}`,
        `Relevance score: ${score}`,
        `Content: ${content.slice(0, 2500)}`,
      ].join("\n");
    })
    .join("\n\n");

  return [
    "LIVE WEB SEARCH RESULT",
    `Query: ${query}`,
    "The following information was retrieved from Tavily web search.",
    "Use these sources as the basis for current/recent claims.",
    "Do not invent facts that are not supported by the sources.",
    "",
    formattedResults,
  ].join("\n");
}

/*
 * =========================================================
 * FIND TOOL FOR REQUEST
 * =========================================================
 *
 * AI-first routing:
 * - A tool is optional.
 * - A tool is selected only when the current request clearly
 *   matches its capability.
 * - If no tool matches, the AI answers normally.
 * - A failed tool must never become the final user-facing answer.
 */

const ROUTER_STOP_WORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "by", "can", "could",
  "do", "does", "for", "from", "get", "give", "has", "have", "how",
  "i", "in", "is", "it", "me", "my", "of", "on", "please", "tell",
  "the", "this", "to", "was", "what", "when", "where", "which",
  "who", "why", "with", "would", "you", "your", "about", "happened",
  "happen", "show", "want", "need", "know", "now", "today"
]);

const ROUTER_CAPABILITIES: Record<string, string[]> = {
  weather: [
    "weather", "temperature", "forecast", "climate", "rain",
    "rainfall", "humidity", "wind", "windy", "snow", "snowfall",
    "celsius", "fahrenheit", "degrees"
  ],
  calculator: [
    "calculator", "calculate", "calculation", "math", "mathematics",
    "compute", "computation", "arithmetic", "sum", "multiply",
    "multiplication", "divide", "division", "subtract", "subtraction",
    "addition", "plus", "minus", "times", "percentage", "percent"
  ],
  database: [
    "database", "db", "record", "records", "query", "customer",
    "customers", "order", "orders", "transaction", "transactions",
    "lookup"
  ],
  email: [
    "email", "e-mail", "mail", "send email", "send mail"
  ],
  webhook: [
    "webhook", "trigger", "callback"
  ],
  webSearch: [
    "web search", "search the web", "search online", "browse the web",
    "browse online", "search online", "latest", "breaking", "news",
    "recent", "recently", "current status", "updates", "what happened",
    "what's happening", "latest developments"
  ],
};

function normalizeRouterText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^\w\s+*/%.-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenize(value: string): string[] {
  return normalizeRouterText(value)
    .split(/\s+/)
    .filter(Boolean)
    .filter((token) => !ROUTER_STOP_WORDS.has(token));
}

function detectRequestedCapabilities(input: string): Set<string> {
  const normalized = normalizeRouterText(input);
  const capabilities = new Set<string>();

  for (const [capability, aliases] of Object.entries(ROUTER_CAPABILITIES)) {
    for (const alias of aliases) {
      const escaped = alias
        .toLowerCase()
        .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
        .replace(/\s+/g, "\\s+");

      if (new RegExp(`\\b${escaped}\\b`, "i").test(normalized)) {
        capabilities.add(capability);
        break;
      }
    }
  }

  if (/\d\s*[\+\-*/%]\s*\d/.test(normalized)) {
    capabilities.add("calculator");
  }

  return capabilities;
}

function isWeatherTool(tool: AgentTool): boolean {
  const toolText = `${tool.name || ""} ${tool.description || ""}`;

  return /\b(weather|forecast|temperature|humidity|rainfall|climate)\b/i.test(
    toolText
  );
}

function isWebSearchTool(tool: AgentTool): boolean {
  const toolText = `${tool.name || ""} ${tool.description || ""}`;

  return /\b(web search|search the web|search engine|tavily|live web|online search)\b/i.test(
    toolText
  );
}

function getToolCapabilities(tool: AgentTool): Set<string> {
  const capabilities = detectRequestedCapabilities(
    `${tool.name || ""} ${tool.description || ""}`
  );

  if (isWeatherTool(tool)) {
    capabilities.add("weather");
  }

  if (isWebSearchTool(tool)) {
    capabilities.add("webSearch");
  }

  return capabilities;
}

function getMeaningfulToolTokens(tool: AgentTool): Set<string> {
  // Endpoint, method and generic type are deliberately excluded.
  return new Set(
    tokenize(`${tool.name || ""} ${tool.description || ""}`)
  );
}

function scoreToolMatch(
  tool: AgentTool,
  input: string
): number {
  // Tool status is intentionally NOT checked here.
  // The router identifies the requested capability first;
  // the governance policy decides whether the tool may execute.
  // This allows DISABLED tools to reach governance and receive BLOCK.
  if (!tool) {
    return 0;
  }

  const request = input.trim();

  if (!request) {
    return 0;
  }

  const normalizedRequest = normalizeRouterText(request);
  const requestTokens = new Set(tokenize(request));
  const toolTokens = getMeaningfulToolTokens(tool);
  const requestedCapabilities = detectRequestedCapabilities(request);
  const toolCapabilities = getToolCapabilities(tool);

  // A location such as Delhi can never activate Weather API by itself.
  if (isWeatherTool(tool) && !requestedCapabilities.has("weather")) {
    return 0;
  }

  // A Web Search tool must only activate for an explicit live/web request.
  if (isWebSearchTool(tool) && !isWebSearchRequest(request)) {
    return 0;
  }

  // Explicit capability = only compatible tools are eligible.
  if (requestedCapabilities.size > 0) {
    const sharedCapability = [...requestedCapabilities].some(
      (capability) => toolCapabilities.has(capability)
    );

    if (!sharedCapability) {
      return 0;
    }

    let score = 10;

    for (const token of requestTokens) {
      if (toolTokens.has(token)) {
        score += 2;
      }
    }

    return score;
  }

  // No explicit capability: use meaningful name/description overlap.
  let score = 0;

  for (const token of requestTokens) {
    if (toolTokens.has(token)) {
      score += 2;
    }
  }

  const toolName = normalizeRouterText(tool.name || "");

  if (toolName && normalizedRequest.includes(toolName)) {
    score += 10;
  }

  // One accidental word is not enough.
  return score >= 4 ? score : 0;
}

function findMatchingTool(
  tools: AgentTool[],
  input: string
): AgentTool | null {
  if (!tools.length) {
    console.log("Tool router: no tools configured");
    return null;
  }

  const ranked = tools
    .map((tool) => ({
      tool,
      score: scoreToolMatch(tool, input),
    }))
    .filter((candidate) => candidate.score > 0)
    .sort((a, b) => b.score - a.score);

  if (!ranked.length) {
    console.log("Tool router: no matching tool");
    return null;
  }

  console.log(
    "Tool router candidates:",
    ranked
      .map(
        (candidate) =>
          `${candidate.tool.name}=score:${candidate.score}`
      )
      .join(" | ")
  );

  const selected = ranked[0];

  console.log(
    `Tool router selected: ${selected.tool.name} (score=${selected.score})`
  );

  return selected.tool;
}

/*
 * =========================================================
 * SAFE OPTIONAL TOOL EXECUTION
 * =========================================================
 *
 * A tool failure must fall back to the AI. It must never
 * directly become the final execution output.
 */

async function safelyExecuteTool(
  tool: AgentTool,
  currentUserRequest: string,
  approvedByHuman = false
): Promise<
  | { success: true; toolName: string; output: string }
  | { success: false; toolName: string; error: string }
> {
  try {
    const output = isWebSearchTool(tool)
      ? await executeTavilySearch(currentUserRequest)
      : await executeApiTool(
          tool,
          currentUserRequest,
          approvedByHuman
        );

    return {
      success: true,
      toolName: tool.name,
      output,
    };
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Unknown tool error";

    console.error(
      `Optional tool "${tool.name}" failed:`,
      message
    );

    return {
      success: false,
      toolName: tool.name,
      error: message,
    };
  }
}

/*
 * =========================================================
 * GOVERNANCE / AUDIT HELPERS
 * =========================================================
 */

function toObjectId(value: unknown): any {
  return value;
}

async function writeAuditLog(params: {
  eventType:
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
  outcome: "SUCCESS" | "BLOCKED" | "PENDING" | "FAILED" | "INFO";
  executionId?: unknown;
  agentId?: unknown;
  userId?: unknown;
  toolId?: unknown;
  agentName?: string;
  toolName?: string;
  action?: string;
  riskLevel?: string;
  requiresApproval?: boolean;
  inputSummary?: string;
  decisionReason?: string;
  metadata?: Record<string, unknown>;
}) {
  try {
    await AuditLog.create({
      ...params,
      executionId: params.executionId
        ? toObjectId(params.executionId)
        : undefined,
      agentId: params.agentId ? toObjectId(params.agentId) : undefined,
      userId: params.userId ? toObjectId(params.userId) : undefined,
      toolId: params.toolId ? toObjectId(params.toolId) : undefined,
    });
  } catch (error) {
    /*
     * Audit logging must not silently turn a successful AI execution
     * into a failed execution during this first integration step.
     * The policy decision itself remains deterministic.
     */
    console.error("Audit log write failed:", error);
  }
}

async function evaluateAndAuditToolPolicy(
  tool: AgentTool,
  context: {
    executionId?: unknown;
    agentId?: unknown;
    userId?: unknown;
    agentName?: string;
    currentUserRequest: string;
  }
) {
  const policy = evaluateToolPolicy({
    status: tool.status ?? "DISABLED",
    riskLevel: tool.riskLevel,
    requiresApproval: Boolean(tool.requiresApproval),
  });

  console.log(
    `Governance decision: ${policy.decision} | tool=${tool.name} | risk=${policy.riskLevel} | approval=${policy.requiresApproval}`
  );
  console.log(`Governance reason: ${policy.reason}`);

  await writeAuditLog({
    eventType: "TOOL_SELECTED",
    outcome: "INFO",
    executionId: context.executionId,
    agentId: context.agentId,
    userId: context.userId,
    toolId: tool._id,
    agentName: context.agentName,
    toolName: tool.name,
    action: "TOOL_SELECTION",
    riskLevel: policy.riskLevel,
    requiresApproval: policy.requiresApproval,
    inputSummary: context.currentUserRequest.slice(0, 4000),
    decisionReason: "Tool selected by AgentForge router.",
  });

  if (policy.decision === "ALLOW") {
    await writeAuditLog({
      eventType: "TOOL_ALLOWED",
      outcome: "SUCCESS",
      executionId: context.executionId,
      agentId: context.agentId,
      userId: context.userId,
      toolId: tool._id,
      agentName: context.agentName,
      toolName: tool.name,
      action: "POLICY_DECISION",
      riskLevel: policy.riskLevel,
      requiresApproval: false,
      inputSummary: context.currentUserRequest.slice(0, 4000),
      decisionReason: policy.reason,
    });
  } else if (policy.decision === "BLOCK") {
    await writeAuditLog({
      eventType: "TOOL_BLOCKED",
      outcome: "BLOCKED",
      executionId: context.executionId,
      agentId: context.agentId,
      userId: context.userId,
      toolId: tool._id,
      agentName: context.agentName,
      toolName: tool.name,
      action: "POLICY_DECISION",
      riskLevel: policy.riskLevel,
      requiresApproval: false,
      inputSummary: context.currentUserRequest.slice(0, 4000),
      decisionReason: policy.reason,
    });
  } else {
    await writeAuditLog({
      eventType: "APPROVAL_REQUESTED",
      outcome: "PENDING",
      executionId: context.executionId,
      agentId: context.agentId,
      userId: context.userId,
      toolId: tool._id,
      agentName: context.agentName,
      toolName: tool.name,
      action: "POLICY_DECISION",
      riskLevel: policy.riskLevel,
      requiresApproval: true,
      inputSummary: context.currentUserRequest.slice(0, 4000),
      decisionReason: policy.reason,
    });
  }

  return policy;
}

/*
 * =========================================================
 * START WORKER
 * =========================================================
 */


const POLICY_RISK_ORDER: Record<PolicyRiskLevel, number> = {
  LOW: 1,
  MEDIUM: 2,
  HIGH: 3,
  CRITICAL: 4,
};

function normalizeApprovalRisk(
  value: unknown
): PolicyRiskLevel {
  if (
    value === "LOW" ||
    value === "MEDIUM" ||
    value === "HIGH" ||
    value === "CRITICAL"
  ) {
    return value;
  }

  return "LOW";
}

function sameObjectId(
  left: unknown,
  right: unknown
): boolean {
  if (left == null || right == null) {
    return false;
  }

  return String(left) === String(right);
}

async function loadApprovedExecutionApproval(
  approvalId: unknown,
  execution: any,
  agent: any
) {
  if (!approvalId) {
    return null;
  }

  const approval = await ApprovalRequest.findOne({
    _id: approvalId,
    status: "APPROVED",
    consumedAt: { $exists: false },
  });

  if (!approval) {
    throw new Error(
      "Approved execution cannot continue because the approval request is missing, already consumed, or no longer approved."
    );
  }

  if (!sameObjectId(approval.executionId, execution._id)) {
    throw new Error(
      "Approval request does not belong to this execution."
    );
  }

  if (!sameObjectId(approval.agentId, agent._id)) {
    throw new Error(
      "Approval request does not belong to this agent."
    );
  }

  return approval;
}

async function consumeApproval(
  approvalId: unknown
) {
  if (!approvalId) {
    throw new Error(
      "Approval ID is missing."
    );
  }

  const consumed = await ApprovalRequest.findOneAndUpdate(
    {
      _id: approvalId,
      status: "APPROVED",
      consumedAt: { $exists: false },
    },
    {
      $set: {
        consumedAt: new Date(),
      },
    },
    {
      new: true,
    }
  );

  if (!consumed) {
    throw new Error(
      "This approval has already been consumed and cannot be reused."
    );
  }

  return consumed;
}

async function createOrGetPendingApproval(params: {
  executionId: string;
  agentId: string;
  toolId: string;
  requestedBy: string;
  agentName: string;
  toolName: string;
  riskLevel: PolicyRiskLevel;
  inputSummary: string;
  decisionReason: string;
}) {
  const existing = await ApprovalRequest.findOne({
    executionId: params.executionId,
    toolId: params.toolId,
    status: "PENDING",
  }).sort({
    createdAt: -1,
  });

  if (existing) {
    return existing;
  }

  return ApprovalRequest.create({
    executionId: params.executionId,
    agentId: params.agentId,
    toolId: params.toolId,
    requestedBy: params.requestedBy,
    status: "PENDING",
    riskLevel: params.riskLevel,
    toolName: params.toolName,
    agentName: params.agentName,
    inputSummary: params.inputSummary,
    decisionReason: params.decisionReason,
  });
}

/*
 * =========================================================
 * START WORKER
 * =========================================================
 */

async function startWorker() {
  const healthServer = createServer((req, res) => {
    if (req.method !== "GET") {
      res.writeHead(405, {
        "Allow": "GET",
        "Content-Type": "application/json",
      });
      res.end(JSON.stringify({ status: "method_not_allowed" }));
      return;
    }

    if (req.url?.split("?")[0] !== "/health") {
      res.writeHead(404, {
        "Content-Type": "application/json",
      });
      res.end(JSON.stringify({ status: "not_found" }));
      return;
    }

    res.writeHead(200, {
      "Content-Type": "application/json",
    });
    res.end(
      JSON.stringify({
        status: "ok",
        service: "agentforge-worker",
      })
    );
  });
  const port = Number(process.env.PORT) || 10000;
  let worker: Worker | undefined;
  let shutdownStarted = false;
  let shutdownPromise: Promise<void> | undefined;

  const shutdown = (reason: string): Promise<void> => {
    if (shutdownPromise) {
      return shutdownPromise;
    }
    shutdownStarted = true;
    console.log(`Worker received ${reason}; shutting down.`);
    shutdownPromise = (async () => {
      if (healthServer.listening) {
        try {
          await new Promise<void>((resolve, reject) => {
            healthServer.close((error) => {
              if (error) {
                reject(error);
              } else {
                resolve();
              }
            });
          });
        } catch (error) {
          console.error("Failed to close worker health server:", error);
          process.exitCode = 1;
        }
      }

      if (worker) {
        try {
          await worker.close();
        } catch (error) {
          console.error("Failed to close BullMQ worker:", error);
          process.exitCode = 1;
        }
      }

      try {
        await mongoose.disconnect();
      } catch (error) {
        console.error("Failed to disconnect worker from MongoDB:", error);
        process.exitCode = 1;
      }
    })();
    return shutdownPromise;
  };

  process.once("SIGTERM", () => {
    void shutdown("SIGTERM");
  });
  process.once("SIGINT", () => {
    void shutdown("SIGINT");
  });

  try {
    await new Promise<void>((resolve, reject) => {
      const onError = (error: Error) => reject(error);
      healthServer.once("error", onError);
      healthServer.listen(port, "0.0.0.0", () => {
        healthServer.removeListener("error", onError);
        if (shutdownStarted) {
          healthServer.close(() => {
            reject(new Error("Startup interrupted during shutdown."));
          });
          return;
        }
        resolve();
      });
    });
    console.log(`Worker health server listening on port ${port}`);
    if (shutdownStarted) {
      return;
    }

    /*
     * Connect worker to MongoDB.
     */
    await mongoose.connect(
      MONGODB_URI
    );

    if (shutdownStarted) {
      await mongoose.disconnect();
      return;
    }

    console.log(
      "Worker connected to MongoDB"
    );

  console.log(
    "Ollama URL:",
    OLLAMA_URL
  );

  console.log(
    "Primary Ollama model:",
    PRIMARY_MODEL
  );

  console.log(
    "Fallback Ollama model:",
    FALLBACK_MODEL
  );

  console.log(
    "Tavily Web Search:",
    TAVILY_API_KEY ? "configured" : "not configured"
  );

  if (TAVILY_API_KEY) {
    console.log(
      "Tavily endpoint:",
      TAVILY_API_URL
    );
  }

  console.log(
    "Agent model selection: enabled (agent.model is used as primary)"
  );

  /*
   * =======================================================
   * BULLMQ WORKER
   * =======================================================
   */

  const executionWorker = new Worker(
    "agent-executions",

    async (job) => {
      console.log(
        "Processing execution:",
        job.id
      );

      /*
       * Read job data.
       */
      const {
        executionId,
        agentId,
        input: rawInput,
        approvalId,
      } = job.data;

      const input = normalizeUserInput(rawInput);

      if (!input) {
        throw new Error("Execution input is empty");
      }

      /*
       * =====================================================
       * LOAD EXECUTION
       * =====================================================
       */

      console.log(
        "STEP 1: Loading execution..."
      );

      const execution =
        await Execution.findById(
          executionId
        );

      console.log(
        "STEP 1 SUCCESS: Execution loaded"
      );

      if (!execution) {
        throw new Error(
          "Execution not found"
        );
      }

      /*
       * =====================================================
       * LOAD AGENT
       * =====================================================
       *
       * IMPORTANT:
       *
       * We intentionally DO NOT use:
       *
       * .populate("tools")
       *
       * The Agent stores Tool ObjectIds.
       * We load the Tool documents directly below.
       */

      console.log(
        "STEP 2: Loading agent..."
      );

      const agent =
        await Agent.findById(
          agentId
        );

      console.log(
        "STEP 2 SUCCESS: Agent loaded"
      );

      if (!agent) {
        execution.status =
          "FAILED";

        execution.error =
          "Agent not found";

        execution.completedAt =
          new Date();

        await execution.save();

        throw new Error(
          "Agent not found"
        );
      }

      const agentVersionId = (execution as any).agentVersionId;
      if (agentVersionId) {
        const agentVersion = await AgentVersion.findOne({
          _id: agentVersionId,
          agentId: agent._id,
        });

        if (!agentVersion) {
          execution.status = "FAILED";
          execution.error = "The execution's pinned agent version could not be found.";
          execution.completedAt = new Date();
          await execution.save();
          throw new Error("Pinned agent version not found");
        }

        agent.name = agentVersion.name;
        agent.description = agentVersion.description;
        agent.instructions = agentVersion.instructions;
        agent.set("model", agentVersion.model);
        agent.temperature = agentVersion.temperature;
        agent.status = agentVersion.status as any;
        agent.riskLevel = agentVersion.riskLevel as any;
        agent.tools = agentVersion.tools as any;
        agent.knowledgeBaseIds = agentVersion.knowledgeBaseIds as any;
      }

      /*
       * Approval re-entry: this job was created by an OWNER/ADMIN
       * after approving a WAITING_APPROVAL execution.
       */
      let approvedApproval: any = null;

      if (approvalId) {
        approvedApproval =
          await loadApprovedExecutionApproval(
            approvalId,
            execution,
            agent
          );

        console.log(
          `Human approval validated: ${approvedApproval._id.toString()}`
        );
      }

      try {
        /*
         * ===================================================
         * MARK EXECUTION AS RUNNING
         * ===================================================
         */

        execution.status =
          "RUNNING";

        execution.startedAt =
          new Date();

        await execution.save();

        await writeAuditLog({
          eventType: "EXECUTION_STARTED",
          outcome: "INFO",
          executionId,
          agentId,
          userId: (execution as any).userId,
          agentName: agent.name,
          action: "EXECUTION",
          inputSummary: input.slice(0, 4000),
          decisionReason: "Agent execution started.",
        });

        console.log(
          "Agent:",
          agent.name
        );

        console.log(
          "Configured model:",
          agent.model
        );

        console.log(
          "Primary model:",
          PRIMARY_MODEL
        );

        console.log(
          "Fallback model:",
          FALLBACK_MODEL
        );

        console.log(
          "Input:",
          input
        );

        /*
         * ===================================================
         * AGENT INSTRUCTIONS
         * ===================================================
         */

        /*
         * ===================================================
         * AGENT RUNTIME SYSTEM INSTRUCTIONS
         * ===================================================
         *
         * The Agent's saved instructions define its role, but
         * they should not prevent it from answering ordinary
         * user questions. AgentForge adds a runtime layer that
         * makes the agent behave like a general-purpose AI
         * unless the request specifically requires a tool.
         */
        const agentInstructions =
          agent.instructions?.trim() ||
          "You are a helpful AI agent.";

        const workflowContext =
          extractWorkflowRuntimeContext(input);

        const runtimeNow = new Date();
        const runtimeDateUTC = runtimeNow.toISOString();
        const runtime = getIndiaDateTime();

        const instructions = `
You are an AI agent running inside AgentForge.

Your job is to understand the user's request and provide a useful, direct, natural answer.

GENERAL BEHAVIOR:
- Answer ordinary questions using your knowledge and reasoning.
- Handle programming, mathematics, science, technology, writing, explanations, general knowledge, brainstorming, and normal conversation.
- Do not refuse a normal question merely because no external tool is available.
- Follow the user's request directly. Avoid unnecessary meta-commentary.
- For coding questions, provide working code and explain it when useful.
- For calculations, reason carefully and give the result.
- If clarification is genuinely necessary, ask one concise question.
- Never invent live/current facts.
- If AgentForge provides a successful tool result, treat that result as the source of truth and use it when relevant.
- If AgentForge provides live web-search results, use those sources for current/recent claims and do not substitute invented facts.
- When web-search results include URLs, mention the relevant source URLs in the answer when useful.
- A tool is optional. Never make the existence or failure of a tool prevent you from answering.
- If no tool is selected, answer normally from your knowledge and reasoning.
- If a tool fails, answer normally unless the user's request specifically requires live data that is unavailable.
- Never claim a tool was used unless AgentForge actually executed it successfully.
- Never invent tool results, prices, weather values, dates, times, or other live data.

CURRENT RUNTIME TIME (UTC): ${runtimeDateUTC}
CURRENT RUNTIME DATE (INDIA): ${runtime.date}
CURRENT RUNTIME TIME (INDIA): ${runtime.time}

AGENT-SPECIFIC INSTRUCTIONS:
${agentInstructions}

These agent-specific instructions define the agent's role and preferences; they do not prevent it from answering ordinary questions unless they explicitly impose a restriction.
${getWorkflowSystemOverride(workflowContext)}
`;

        const temperature =
          agent.temperature ?? 0.7;

        /*
         * Deterministic runtime answers.
         * Do not ask a small local LLM for facts that can be
         * obtained exactly from the server clock.
         */
        const currentUserRequest =
          extractCurrentUserRequest(input);

        console.log(
          "Current user request:",
          currentUserRequest
        );

        const deterministicOutput =
          getDeterministicRuntimeAnswer(currentUserRequest);

        if (deterministicOutput) {
          console.log(
            "Built-in runtime answer generated; LLM/tool execution skipped"
          );
        }

        /*
         * ===================================================
         * LOAD SELECTED TOOLS
         * ===================================================
         */

        console.log(
          "STEP 3: Loading tools..."
        );

        /*
         * Agent stores Tool ObjectIds.
         */
        const toolIds =
          Array.isArray(
            (agent as any).tools
          )
            ? (agent as any).tools
            : [];

        console.log(
          "Selected tool IDs:",
          toolIds.map(
            (id: any) =>
              id.toString()
          )
        );

        /*
         * Directly query Tool collection.
         *
         * This avoids Mongoose populate("tools")
         * and therefore avoids the Tool registration
         * problem we were seeing.
         */
        const configuredTools =
          await Tool.find({
            _id: {
              $in: toolIds,
            },
          }).lean();

        console.log(
          "STEP 3 SUCCESS: Tools loaded"
        );

        console.log(
          "Loaded tools:",
          configuredTools.length
        );

        configuredTools.forEach(
          (tool) => {
            console.log(
              `Tool: ${tool.name} | type=${tool.type} | status=${tool.status} | risk=${tool.riskLevel} | approval=${tool.requiresApproval}`
            );
          }
        );
        /*
         * ===================================================
         * TOOL EXECUTION
         * ===================================================
         */

        let toolContext = "";

        /*
         * Governance decisions must be enforced before model generation.
         * BLOCK and REQUIRE_APPROVAL are deterministic system outcomes;
         * the LLM must never be allowed to invent a result for them.
         */
        let governanceOutput: string | null = null;
        let governanceDecision: PolicyEvaluation | null = null;

        /*
         * Tool selection uses ONLY the current user request.
         * The complete conversation remains available to the AI.
         */
        const matchingTool = deterministicOutput
          ? null
          : findMatchingTool(
              configuredTools.map((tool): AgentTool => ({
                _id: String(tool._id),
                name: tool.name,
                description: tool.description,
                type: tool.type,
                endpoint: tool.endpoint,
                method: tool.method,
                status: tool.status ?? "DISABLED",
                requiresApproval: tool.requiresApproval,
                riskLevel: tool.riskLevel,
              })),
              currentUserRequest
            );

        const useBuiltInWebSearch =
          !deterministicOutput &&
          !matchingTool &&
          isWebSearchRequest(currentUserRequest) &&
          !detectRequestedCapabilities(currentUserRequest).has("weather") &&
          !detectRequestedCapabilities(currentUserRequest).has("calculator");

        if (
          approvedApproval &&
          !matchingTool
        ) {
          throw new Error(
            "Approved execution could not find the originally approved tool for this request."
          );
        }

        if (useBuiltInWebSearch) {
          console.log(
            "Built-in Web Search selected: Tavily"
          );

          const webSearchExecution = await (async () => {
            try {
              const output = await executeTavilySearch(
                currentUserRequest
              );

              return {
                success: true as const,
                toolName: "Tavily Web Search",
                output,
              };
            } catch (error) {
              const message =
                error instanceof Error
                  ? error.message
                  : "Unknown web search error";

              console.error(
                "Optional Tavily Web Search failed:",
                message
              );

              return {
                success: false as const,
                toolName: "Tavily Web Search",
                error: message,
              };
            }
          })();

          if (webSearchExecution.success) {
            console.log(
              `Tavily Web Search succeeded: ${webSearchExecution.output.length} characters of search context returned`
            );

            toolContext = `
LIVE WEB SEARCH RESULTS — TAVILY

Tool name: ${webSearchExecution.toolName}

The following results were retrieved from the live web for the user's current request.
Use them as the source of truth for current/recent claims.
Do not invent current facts that are not supported by these results.
Source URLs may be included naturally in the final answer.

${webSearchExecution.output}
`;
          } else {
            toolContext = `
OPTIONAL WEB SEARCH FAILURE — INTERNAL CONTEXT ONLY

Tavily Web Search was unavailable.

Internal error:
${webSearchExecution.error}

FINAL ANSWER RULES:
- Do NOT return this internal error to the user.
- Do NOT fabricate live/current information.
- Answer using your existing knowledge where possible.
- If the request specifically requires live information, clearly state that live search was unavailable.
`;
          }
        } else if (matchingTool) {
          console.log(
            `Matching tool found: ${matchingTool.name}`
          );

          const governance = await evaluateAndAuditToolPolicy(
            matchingTool,
            {
              executionId,
              agentId,
              userId: (execution as any).userId,
              agentName: agent.name,
              currentUserRequest,
            }
          );

          governanceDecision = governance;

          /*
           * A human approval is narrow: it applies only to the same
           * tool, and only while the current risk has not increased.
           */
          if (approvedApproval) {
            const approvedRisk =
              normalizeApprovalRisk(
                approvedApproval.riskLevel
              );

            const currentRisk =
              normalizeApprovalRisk(
                matchingTool.riskLevel
              );

            const riskIncreased =
              POLICY_RISK_ORDER[currentRisk] >
              POLICY_RISK_ORDER[approvedRisk];

            if (
              !sameObjectId(
                approvedApproval.toolId,
                matchingTool._id
              )
            ) {
              throw new Error(
                "Approved tool does not match the tool selected for this execution."
              );
            }

            if (
              matchingTool.status !== "ACTIVE"
            ) {
              governanceDecision = {
                decision: "BLOCK",
                riskLevel: currentRisk,
                requiresApproval: false,
                reason:
                  "Tool is disabled and cannot be executed even after approval.",
              };
            } else if (riskIncreased) {
              governanceDecision = {
                decision: "REQUIRE_APPROVAL",
                riskLevel: currentRisk,
                requiresApproval: true,
                reason:
                  "Tool risk increased after the original approval was granted. A new approval is required.",
              };
            } else {
              governanceDecision = {
                decision: "ALLOW",
                riskLevel: currentRisk,
                requiresApproval: false,
                reason:
                  "Tool execution authorized by the previously granted human approval.",
              };

              console.log(
                `Governance override: human approval granted for ${matchingTool.name}`
              );

              await writeAuditLog({
                eventType: "TOOL_ALLOWED",
                outcome: "SUCCESS",
                executionId,
                agentId,
                userId: (execution as any).userId,
                toolId: matchingTool._id,
                agentName: agent.name,
                toolName: matchingTool.name,
                action: "APPROVED_TOOL_EXECUTION",
                riskLevel: currentRisk,
                requiresApproval: false,
                inputSummary:
                  currentUserRequest.slice(0, 4000),
                decisionReason:
                  "Tool execution authorized by the approved human decision.",
                metadata: {
                  approvalId:
                    approvedApproval._id.toString(),
                  originallyApprovedRisk:
                    approvedRisk,
                },
              });
            }
          }

          if (governanceDecision?.decision === "BLOCK") {
            console.log(
              `Tool "${matchingTool.name}" blocked by governance`
            );

            governanceOutput =
              approvedApproval
                ? `This request could not be completed because the ${matchingTool.name} is currently disabled. The previously granted approval was not used.`
                : `This request could not be completed because the ${matchingTool.name} is currently disabled.`;

            execution.output =
              governanceOutput;

            execution.status =
              "BLOCKED";

            execution.error =
              "";

            execution.completedAt =
              new Date();

            await execution.save();

            await writeAuditLog({
              eventType: "EXECUTION_COMPLETED",
              outcome: "BLOCKED",
              executionId,
              agentId,
              userId: (execution as any).userId,
              agentName: agent.name,
              toolName: matchingTool.name,
              toolId: matchingTool._id,
              action: "EXECUTION",
              riskLevel:
                governanceDecision.riskLevel,
              requiresApproval: false,
              inputSummary:
                currentUserRequest.slice(0, 4000),
              decisionReason:
                governanceDecision.reason,
            });

            return {
              success: true,
              executionId,
              output: governanceOutput,
              model: "AgentForge Governance",
              blocked: true,
            };
          } else if (governanceDecision?.decision === "REQUIRE_APPROVAL") {
            console.log(
              `Tool "${matchingTool.name}" paused: human approval required`
            );

            /*
             * If an approved execution reaches this branch, the policy
             * changed after approval and the old approval cannot execute it.
             */
            if (approvedApproval) {
              governanceOutput =
                `This action requires a new human approval because the ${matchingTool.name} policy changed after the original approval. The tool was not executed.`;

              execution.output =
                governanceOutput;

              execution.status =
                "WAITING_APPROVAL";

              execution.error =
                "";

              execution.completedAt =
                undefined;

              await execution.save();

              return {
                success: true,
                executionId,
                output: governanceOutput,
                model: "AgentForge Governance",
                waitingForApproval: true,
              };
            }

            const pendingApproval =
              await createOrGetPendingApproval({
                executionId,
                agentId,
                toolId: matchingTool._id,
                requestedBy:
                  String((execution as any).userId),
                agentName: agent.name,
                toolName: matchingTool.name,
                riskLevel:
                  governanceDecision.riskLevel,
                inputSummary:
                  currentUserRequest.slice(0, 4000),
                decisionReason:
                  governanceDecision.reason,
              });

            governanceOutput =
              `This action requires human approval before the ${matchingTool.name} can be executed. Approval request ${pendingApproval._id.toString()} is now waiting for review.`;

            execution.output =
              governanceOutput;

            execution.status =
              "WAITING_APPROVAL";

            execution.error =
              "";

            execution.completedAt =
              undefined;

            await execution.save();

            /*
             * The policy helper already records APPROVAL_REQUESTED.
             * This second audit event ties the persisted approval record
             * to its MongoDB identifier for easier audit-trail tracing.
             */
            await writeAuditLog({
              eventType: "APPROVAL_REQUESTED",
              outcome: "PENDING",
              executionId,
              agentId,
              userId: (execution as any).userId,
              toolId: matchingTool._id,
              agentName: agent.name,
              toolName: matchingTool.name,
              action: "APPROVAL_QUEUE",
              riskLevel:
                governanceDecision.riskLevel,
              requiresApproval: true,
              inputSummary:
                currentUserRequest.slice(0, 4000),
              decisionReason:
                governanceDecision.reason,
              metadata: {
                approvalId:
                  pendingApproval._id.toString(),
              },
            });

            console.log(
              `Approval request created: ${pendingApproval._id.toString()}`
            );

          } else {
            /*
             * Consume a granted approval only at the point where the
             * exact approved tool is about to execute.
             */
            if (approvedApproval) {
              approvedApproval =
                await consumeApproval(
                  approvedApproval._id
                );

              console.log(
                `Human approval consumed: ${approvedApproval._id.toString()}`
              );
            }

            const toolExecution =
              await safelyExecuteTool(
                matchingTool,
                currentUserRequest,
                Boolean(approvedApproval)
              );

            if (toolExecution.success) {
              await writeAuditLog({
                eventType: "TOOL_EXECUTED",
                outcome: "SUCCESS",
                executionId,
                agentId,
                userId: (execution as any).userId,
                toolId: matchingTool._id,
                agentName: agent.name,
                toolName: matchingTool.name,
                action: "TOOL_EXECUTION",
                riskLevel: governance.riskLevel,
                requiresApproval: false,
                inputSummary:
                  currentUserRequest.slice(0, 4000),
                decisionReason: approvedApproval
                  ? "Tool executed after human approval."
                  : "Tool executed after ALLOW policy decision.",
                metadata: approvedApproval
                  ? {
                      approvalId:
                        approvedApproval._id.toString(),
                    }
                  : undefined,
              });

              console.log(
                `Tool "${toolExecution.toolName}" executed successfully`
              );

              toolContext = `
OPTIONAL TOOL RESULT

Tool name: ${toolExecution.toolName}

Tool result:
${toolExecution.output}

Use this result when it is relevant to the user's request.
Explain the result naturally and directly.
Do not invent values that are not present in the tool result.
`;
            } else {
              await writeAuditLog({
                eventType: "TOOL_FAILED",
                outcome: "FAILED",
                executionId,
                agentId,
                userId: (execution as any).userId,
                toolId: matchingTool._id,
                agentName: agent.name,
                toolName: matchingTool.name,
                action: "TOOL_EXECUTION",
                riskLevel: governance.riskLevel,
                requiresApproval: false,
                inputSummary: currentUserRequest.slice(0, 4000),
                decisionReason:
                  "Tool was allowed by policy but execution failed.",
                metadata: {
                  error: (toolExecution as { success: false; error: string }).error,
                },
              });

            const toolError = (toolExecution as { success: false; error: string }).error;

            toolContext = `
OPTIONAL TOOL FAILURE — INTERNAL CONTEXT ONLY

The optional tool "${toolExecution.toolName}" was unavailable.

Internal error:
${toolError}

FINAL ANSWER RULES:
- Do NOT return this internal error to the user.
- Do NOT say execution failed merely because the optional tool failed.
- Do NOT fabricate live/current information.
- Answer the user's request normally using your knowledge and the conversation context.
- If the request specifically requires unavailable live data, clearly explain that limitation and provide any useful non-live information you can.
`;
          }
        }
        } else {
          console.log(
            "No suitable tool selected. Continuing with normal AI generation."
          );

          toolContext = `
NO TOOL REQUIRED

Answer the user's current request directly.
Do not mention AgentForge's internal routing or tools.
`;
        }

        /*
         * ===================================================
         * STOP FOR HUMAN APPROVAL
         * ===================================================
         *
         * Waiting-approval executions must not call the LLM.
         */
        if (
          governanceDecision?.decision ===
            "REQUIRE_APPROVAL" &&
          !approvedApproval
        ) {
          console.log(
            `Execution ${executionId} is waiting for human approval`
          );

          return {
            success: true,
            executionId,
            output: execution.output,
            model: "AgentForge Governance",
            waitingForApproval: true,
          };
        }

        /*
         * ===================================================
         * KNOWLEDGE BASE / RAG RETRIEVAL
         * ===================================================
         */

        let knowledgeContext = "";

        const configuredKnowledgeBaseIds = Array.isArray(
          (agent as any).knowledgeBaseIds
        )
          ? (agent as any).knowledgeBaseIds
          : [];

        if (configuredKnowledgeBaseIds.length > 0) {
          try {
            console.log(
              "RAG: Searching configured knowledge bases..."
            );

            const knowledgeResults =
              await searchAgentKnowledge({
                knowledgeBaseIds: configuredKnowledgeBaseIds,
                ownerId: (execution as any).userId,
                query: currentUserRequest,
                limit: 5,
              });

            knowledgeContext =
              formatKnowledgeContext(knowledgeResults);

            await writeAuditLog({
              eventType: "RAG_SEARCHED",
              outcome: "SUCCESS",
              executionId,
              agentId,
              userId: (execution as any).userId,
              agentName: agent.name,
              action: "KNOWLEDGE_RETRIEVAL",
              metadata: {
                chunksRetrieved: knowledgeResults.length,
                knowledgeBasesSearched:
                  configuredKnowledgeBaseIds.length,
              },
            });

            console.log(
  `RAG: ${knowledgeResults.length} knowledge chunks retrieved`
);

console.log(
  "RAG RETRIEVED CONTENT:",
  JSON.stringify(
    knowledgeResults.map((result: any, index: number) => ({
      source: index + 1,
      documentId: result.documentId,
      chunkIndex: result.chunkIndex,
      score: result.score,
      text: result.text,
    })),
    null,
    2
  )
);
          } catch (knowledgeError) {
            console.error(
              "RAG knowledge retrieval failed:",
              knowledgeError
            );

            knowledgeContext = "";
          }
        }

        const combinedGroundingContext = [
          knowledgeContext.trim(),
          toolContext.trim(),
        ]
          .filter(Boolean)
          .join("\n\n");

        /*
         * ===================================================
         * BUILD AI INPUT
         * ===================================================
         */

        /*
         * For live web searches, give the small local model a clean
         * grounding context instead of asking it to interpret the
         * entire follow-up wrapper first. This prevents Gemma from
         * echoing text such as "Okay, let's continue the conversation..."
         * instead of answering the actual current question.
         *
         * Normal requests keep the existing conversation input so
         * follow-up context continues to work exactly as before.
         */
        const aiInput =
          workflowContext.isWorkflow
            ? `${input}

${
  combinedGroundingContext.trim()
    ? `${combinedGroundingContext}\n\n`
    : ""
}
WORKFLOW OUTPUT CONTRACT:
${
                workflowContext.stepNumber === 1
                  ? "Produce analysis only. Do not answer the original customer request and do not provide live/current values."
                  : workflowContext.stepNumber === 2
                  ? "Produce investigation findings only. Treat tool output and retrieved knowledge as evidence. Do not write the final customer-facing answer."
                  : workflowContext.stepNumber === 3
                  ? "Produce the final customer-facing resolution only, using the analysis, investigation, tool and knowledge context above."
                  : "Follow the configured workflow step role exactly."
              }
`
            : combinedGroundingContext.trim()
            ? `${combinedGroundingContext}

LATEST USER REQUEST:
${currentUserRequest}

FINAL ANSWER INSTRUCTION:
Answer the latest user request directly using the retrieved context above when relevant.
Do not repeat the conversation wrapper.
Do not say "Okay, let's continue the conversation".
Do not describe the internal tool or RAG process.
For current/recent claims, rely on live web-search results when provided.
For knowledge-base questions, rely on the retrieved knowledge when provided.
Do not invent facts that are not supported by the available context.
`
            : input;

        /*
         * ===================================================
         * PRIMARY MODEL
         * ===================================================
         */

        let output: string;
        let usedModel: string;
        let promptTokens: number | undefined;
        let completionTokens: number | undefined;

        if (deterministicOutput) {
          output = deterministicOutput;
          usedModel = "AgentForge Runtime";
        } else if (governanceOutput) {
          /*
           * BLOCK / REQUIRE_APPROVAL are security decisions, not AI
           * decisions. Return the system-controlled message directly.
           */
          output = governanceOutput;
          usedModel = "AgentForge Governance";
        } else {
          const configuredAgentModel =
            typeof agent.model === "string"
              ? agent.model.trim()
              : "";

          const agentPrimaryModel =
            configuredAgentModel || PRIMARY_MODEL;

          try {
            console.log(
              "----------------------------------------"
            );
            console.log(
              `Trying PRIMARY model: ${agentPrimaryModel}`
            );

            const generation = await generateWithOllama(
              agentPrimaryModel,
              instructions,
              aiInput,
              temperature
            );
            output = generation.output;
            promptTokens = generation.promptTokens;
            completionTokens = generation.completionTokens;

            usedModel = agentPrimaryModel;

            console.log(
              `Primary model ${agentPrimaryModel} succeeded`
            );
          } catch (primaryError) {
            console.error(
              `Primary model ${agentPrimaryModel} failed:`,
              primaryError
            );

            console.log(
              `Switching automatically to FALLBACK model: ${FALLBACK_MODEL}`
            );

            try {
              const generation = await generateWithOllama(
                FALLBACK_MODEL,
                instructions,
                aiInput,
                temperature
              );
              output = generation.output;
              promptTokens = generation.promptTokens;
              completionTokens = generation.completionTokens;

              usedModel = FALLBACK_MODEL;

              console.log(
                `Fallback model ${FALLBACK_MODEL} succeeded`
              );
            } catch (fallbackError) {
              console.error(
                `Fallback model ${FALLBACK_MODEL} also failed:`,
                fallbackError
              );

              throw new Error(
                `Both AI models failed. Primary: ${
                  primaryError instanceof Error
                    ? primaryError.message
                    : "Unknown primary error"
                }. Fallback: ${
                  fallbackError instanceof Error
                    ? fallbackError.message
                    : "Unknown fallback error"
                }`
              );
            }
          }
        }

        /*
         * ===================================================
         * SAVE SUCCESSFUL EXECUTION
         * ===================================================
         */

        console.log(
          "AI response generated successfully"
        );

        console.log(
          "Model used:",
          usedModel
        );

        execution.output =
          output;

        execution.status =
          "COMPLETED";

        execution.promptTokens =
          promptTokens;

        execution.completionTokens =
          completionTokens;

        execution.modelName = usedModel;

        execution.pricing = getModelPricing(usedModel);

        execution.estimatedCost = calculateEstimatedCost(
          usedModel,
          promptTokens,
          completionTokens
        );

        execution.completedAt =
          new Date();

        await execution.save();

        const executionAuditOutcome =
          governanceDecision?.decision === "BLOCK"
            ? "BLOCKED" as const
            : governanceDecision?.decision === "REQUIRE_APPROVAL"
              ? "PENDING" as const
              : "SUCCESS" as const;

        await writeAuditLog({
          eventType: "EXECUTION_COMPLETED",
          outcome: executionAuditOutcome,
          executionId,
          agentId,
          userId: (execution as any).userId,
          agentName: agent.name,
          action: "EXECUTION",
          inputSummary: currentUserRequest.slice(0, 4000),
          decisionReason: "Agent execution completed successfully.",
          metadata: {
            model: usedModel,
            ...(promptTokens !== undefined && { promptTokens }),
            ...(completionTokens !== undefined && { completionTokens }),
          },
        });

        console.log(
          "Execution completed:",
          executionId
        );

        console.log(
          "Final model used:",
          usedModel
        );

        console.log(
          "----------------------------------------"
        );

        return {
          success: true,
          executionId,
          output,
          model: usedModel,
        };
      } catch (error) {
        /*
         * ===================================================
         * EXECUTION FAILED
         * ===================================================
         */

        console.error(
          "AI execution failed:",
          error
        );

        execution.status =
          "FAILED";

        execution.error =
          error instanceof Error
            ? error.message
            : "Unknown AI execution error";

        execution.completedAt =
          new Date();

        await execution.save();

        await writeAuditLog({
          eventType: "EXECUTION_FAILED",
          outcome: "FAILED",
          executionId,
          agentId,
          userId: (execution as any).userId,
          agentName: agent.name,
          action: "EXECUTION",
          inputSummary: input.slice(0, 4000),
          decisionReason:
            error instanceof Error
              ? error.message
              : "Unknown AI execution error",
        });

        throw error;
      }
    },

    {
      connection: {
        url: REDIS_URL,
      },

      /*
       * Give long-running local LLM requests more time.
       */
      lockDuration: 300000,
    }
  );
  worker = executionWorker;

  /*
   * =========================================================
   * WORKER EVENTS
   * =========================================================
   */

  executionWorker.on(
    "completed",
    (job) => {
      console.log(
        `Job ${job.id} completed`
      );
    }
  );

  executionWorker.on(
    "failed",
    (job, error) => {
      console.error(
        `Job ${job?.id} failed:`,
        error.message
      );
    }
  );

  executionWorker.on("ready", () => {
    console.log("BullMQ Redis connection is ready");
  });

  executionWorker.on("error", (error) => {
    console.error("BullMQ Redis connection error", error.message);
  });

  console.log("Waiting for BullMQ Redis connection...");
  await executionWorker.waitUntilReady();
  if (shutdownStarted) {
    return;
  }
  console.log(
    "AgentForge AI execution worker is running"
  );
  } catch (error) {
    console.error("Worker startup error:", error);
    await shutdown("startup failure");
    throw error;
  }
}

/*
 * =========================================================
 * START APPLICATION
 * =========================================================
 */

startWorker().catch(
  () => {
    process.exitCode = 1;
  }
);