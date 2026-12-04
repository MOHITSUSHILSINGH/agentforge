import mongoose from "mongoose";
import ApprovalRequest from "../models/ApprovalRequest";
import AgentVersion from "../models/AgentVersion";
import AuditLog from "../models/Auditlog";
import Evaluation from "../models/Evaluation";
import Execution from "../models/Execution";
import MonitoringAlert, {
  MonitoringAlertSeverity,
  MonitoringAlertStatus,
} from "../models/MonitoringAlert";

export type MonitoringRule = {
  id: string;
  name: string;
  severity: MonitoringAlertSeverity;
  metric: string;
  threshold: number;
  operator: "gt" | "lt" | "gte" | "lte";
  description: string;
};

export const DEFAULT_MONITORING_RULES: MonitoringRule[] = [
  {
    id: "execution-failure-rate",
    name: "High execution failure rate",
    severity: "CRITICAL",
    metric: "failureRate",
    threshold: 20,
    operator: "gt",
    description: "Alert when failed or blocked executions exceed 20%.",
  },
  {
    id: "average-latency",
    name: "High average latency",
    severity: "WARNING",
    metric: "averageLatencyMs",
    threshold: 10000,
    operator: "gt",
    description: "Alert when average completed execution latency exceeds 10 seconds.",
  },
  {
    id: "tool-failure-rate",
    name: "High tool failure rate",
    severity: "CRITICAL",
    metric: "toolFailureRate",
    threshold: 15,
    operator: "gt",
    description: "Alert when tool failures exceed 15%.",
  },
  {
    id: "rag-retrieval-failure",
    name: "Repeated RAG retrieval failures",
    severity: "WARNING",
    metric: "ragFailureRate",
    threshold: 20,
    operator: "gt",
    description: "Alert when RAG searches fail more than 20% of the time.",
  },
  {
    id: "evaluation-regression",
    name: "Evaluation score regression",
    severity: "CRITICAL",
    metric: "evaluationScore",
    threshold: 70,
    operator: "lt",
    description: "Alert when the latest evaluation score is below 70%.",
  },
  {
    id: "approval-bottleneck",
    name: "Approval queue bottleneck",
    severity: "WARNING",
    metric: "pendingApprovals",
    threshold: 10,
    operator: "gte",
    description: "Alert when more than 10 approval requests are pending.",
  },
];

export type MonitoringMetrics = {
  rangeDays: number;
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
    executions: number;
    completed: number;
    failed: number;
    successRate: number | null;
    averageLatencyMs: number | null;
  }>;
  evaluations: Array<{
    agentId: string;
    agentName: string;
    versionId?: string;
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
  trend: Array<{
    date: string;
    total: number;
    completed: number;
    failed: number;
    averageLatencyMs: number | null;
  }>;
};

function isActiveStatus(status: string) {
  return ["QUEUED", "RUNNING", "WAITING_APPROVAL"].includes(status);
}

function durationMs(execution: any): number | null {
  if (!execution.startedAt || !execution.completedAt) return null;
  const duration = new Date(execution.completedAt).getTime() - new Date(execution.startedAt).getTime();
  return Number.isFinite(duration) ? duration : null;
}

function roundedRate(numerator: number, denominator: number): number | null {
  return denominator ? Math.round((numerator / denominator) * 1000) / 10 : null;
}

function average(values: number[]): number | null {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

function objectId(value: unknown) {
  return value instanceof mongoose.Types.ObjectId ? value : null;
}

export async function getMonitoringMetrics(userId: string, days = 30): Promise<MonitoringMetrics> {
  if (!mongoose.isValidObjectId(userId)) {
    throw new Error("Authentication is required.");
  }

  const userObjectId = new mongoose.Types.ObjectId(userId);
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  start.setUTCDate(start.getUTCDate() - (days - 1));
  const match = { userId: userObjectId, createdAt: { $gte: start } };

  const [
    executions,
    auditLogs,
    evaluations,
    approvalRequests,
    agents,
    agentVersions,
  ] = await Promise.all([
    Execution.find(match).sort({ createdAt: -1 }).lean(),
    AuditLog.find(match).sort({ createdAt: -1 }).lean(),
    Evaluation.find({ userId: userObjectId, createdAt: { $gte: start } })
      .sort({ createdAt: -1 })
      .lean(),
    ApprovalRequest.find({ requestedBy: userObjectId, createdAt: { $gte: start } })
      .sort({ createdAt: -1 })
      .lean(),
    mongoose.model("Agent").find({}).select("_id name").lean(),
    AgentVersion.find({}).select("_id agentId versionNumber name").lean(),
  ]);

  const executionGroups = new Map<string, any>();
  const versionGroups = new Map<string, any>();
  const toolGroups = new Map<string, any>();
  const agentGroups = new Map<string, any>();
  const trendGroups = new Map<string, any>();

  for (const execution of executions) {
    const agentId = String(execution.agentId);
    const versionId = execution.agentVersionId ? String(execution.agentVersionId) : "unknown";
    const status = execution.status;
    const latency = durationMs(execution);
    const completed = status === "COMPLETED";
    const failed = status === "FAILED" || status === "BLOCKED";
    const agentGroup = agentGroups.get(agentId) ?? {
      agentId,
      name: "Deleted agent",
      executions: 0,
      completed: 0,
      failed: 0,
      latencies: [],
    };
    const versionGroup = versionGroups.get(versionId) ?? {
      agentId,
      agentName: "Deleted agent",
      versionId,
      versionNumber: execution.agentVersionId ? 0 : 0,
      executions: 0,
      completed: 0,
      failed: 0,
      latencies: [],
    };
    const trendKey = new Date(execution.createdAt).toISOString().slice(0, 10);
    const trendGroup = trendGroups.get(trendKey) ?? {
      date: trendKey,
      total: 0,
      completed: 0,
      failed: 0,
      latencies: [],
    };

    agentGroup.executions += 1;
    agentGroup.completed += completed ? 1 : 0;
    agentGroup.failed += failed ? 1 : 0;
    if (latency !== null) agentGroup.latencies.push(latency);

    versionGroup.executions += 1;
    versionGroup.completed += completed ? 1 : 0;
    versionGroup.failed += failed ? 1 : 0;
    if (latency !== null) versionGroup.latencies.push(latency);

    trendGroup.total += 1;
    trendGroup.completed += completed ? 1 : 0;
    trendGroup.failed += failed ? 1 : 0;
    if (latency !== null) trendGroup.latencies.push(latency);

    if (completed && latency !== null) {
      executionGroups.set(String(execution._id), { latency });
    }

    agentGroups.set(agentId, agentGroup);
    versionGroups.set(versionId, versionGroup);
    trendGroups.set(trendKey, trendGroup);
  }

  const toolEvents = auditLogs.filter((event: any) => event.eventType === "TOOL_EXECUTED" || event.eventType === "TOOL_FAILED");
  for (const event of toolEvents) {
    const toolName = event.toolName || "Unknown tool";
    const group = toolGroups.get(toolName) ?? {
      toolName,
      executions: 0,
      failures: 0,
      latencies: [],
    };
    group.executions += 1;
    if (event.eventType === "TOOL_FAILED") group.failures += 1;
    const metadata = event.metadata ?? {};
    if (typeof metadata.durationMs === "number") group.latencies.push(metadata.durationMs);
    toolGroups.set(toolName, group);
  }

  const ragLogs = auditLogs.filter((event: any) => event.eventType === "RAG_SEARCHED");
  const ragFailures = ragLogs.filter((event: any) => event.outcome === "FAILED").length;
  const ragLatencies = ragLogs
    .map((event: any) => event.metadata?.durationMs)
    .filter((value: unknown): value is number => typeof value === "number");
  const ragChunks = ragLogs.reduce((sum, event: any) => sum + Number(event.metadata?.chunksRetrieved ?? 0), 0);

  const approvalStatuses = approvalRequests.reduce<Record<string, number>>((counts, request: any) => {
    counts[request.status] = (counts[request.status] ?? 0) + 1;
    return counts;
  }, { PENDING: 0, APPROVED: 0, REJECTED: 0, CANCELLED: 0 });
  const approvalWaits = approvalRequests
    .filter((request: any) => request.reviewedAt && request.createdAt)
    .map((request: any) => new Date(request.reviewedAt).getTime() - new Date(request.createdAt).getTime());

  const latestEvaluations = new Map<string, any>();
  for (const evaluation of evaluations) {
    const agentId = String(evaluation.agentId);
    const previous = latestEvaluations.get(agentId);
    if (!previous || new Date(evaluation.createdAt) > new Date(previous.createdAt)) {
      latestEvaluations.set(agentId, evaluation);
    }
  }

  const versionNameMap = new Map<string, string>();
  for (const agent of agents) {
    versionNameMap.set(String(agent._id), String(agent.name));
  }
  const versionDetails = new Map<string, any>();
  for (const version of agentVersions) {
    versionDetails.set(String(version._id), version);
  }

  const versionMetrics = Array.from(versionGroups.values()).map((group: any) => {
    const version = versionDetails.get(group.versionId);
    return {
      ...group,
      agentName: versionNameMap.get(group.agentId) ?? group.agentName,
      versionId: group.versionId,
      versionNumber: version?.versionNumber ?? 0,
      name: version?.name ?? "Unknown version",
    };
  });

  const completedExecutions = executions.filter((execution: any) => execution.status === "COMPLETED");
  const failedExecutions = executions.filter((execution: any) => execution.status === "FAILED" || execution.status === "BLOCKED");
  const completedLatencies = completedExecutions
    .map(durationMs)
    .filter((value): value is number => value !== null);
  const total = executions.length;
  const completed = completedExecutions.length;
  const failed = failedExecutions.length;

  return {
    rangeDays: days,
    summary: {
      total,
      completed,
      failed,
      blocked: executions.filter((execution: any) => execution.status === "BLOCKED").length,
      successRate: roundedRate(completed, total),
      averageLatencyMs: average(completedLatencies),
      inProgress: executions.filter((execution: any) => isActiveStatus(execution.status)).length,
      pendingApprovals: approvalStatuses.PENDING,
    },
    agents: Array.from(agentGroups.values()).map((group: any) => ({
      agentId: group.agentId,
      name: group.name,
      executions: group.executions,
      completed: group.completed,
      failed: group.failed,
      successRate: roundedRate(group.completed, group.executions),
      averageLatencyMs: average(group.latencies),
    })),
    tools: Array.from(toolGroups.values()).map((group: any) => ({
      toolName: group.toolName,
      executions: group.executions,
      failures: group.failures,
      successRate: roundedRate(group.executions - group.failures, group.executions),
      averageLatencyMs: average(group.latencies),
    })),
    versions: versionMetrics,
    evaluations: Array.from(latestEvaluations.values()).map((evaluation: any) => ({
      agentId: String(evaluation.agentId),
      agentName: versionNameMap.get(String(evaluation.agentId)) ?? "Agent",
      versionId: evaluation.agentVersionId ? String(evaluation.agentVersionId) : undefined,
      score: evaluation.overallScore,
      createdAt: evaluation.createdAt,
    })),
    rag: {
      searches: ragLogs.length,
      failures: ragFailures,
      failureRate: roundedRate(ragFailures, ragLogs.length) ?? 0,
      averageLatencyMs: average(ragLatencies),
      chunksRetrieved: ragChunks,
    },
    approval: {
      total: approvalRequests.length,
      pending: approvalStatuses.PENDING,
      approved: approvalStatuses.APPROVED,
      rejected: approvalStatuses.REJECTED,
      averageWaitMs: average(approvalWaits),
    },
    trend: Array.from(trendGroups.values())
      .sort((left, right) => left.date.localeCompare(right.date))
      .map((group: any) => ({
        date: group.date,
        total: group.total,
        completed: group.completed,
        failed: group.failed,
        averageLatencyMs: average(group.latencies),
      })),
  };
}

function evaluateRule(metricValue: number, rule: MonitoringRule) {
  if (rule.operator === "gt") return metricValue > rule.threshold;
  if (rule.operator === "gte") return metricValue >= rule.threshold;
  if (rule.operator === "lt") return metricValue < rule.threshold;
  return metricValue <= rule.threshold;
}

export async function evaluateMonitoringRules(
  userId: string,
  metrics: MonitoringMetrics,
  rules = DEFAULT_MONITORING_RULES
) {
  const alerts: Array<{
    rule: MonitoringRule;
    actual: number;
    message: string;
  }> = [];

  const failureRate = metrics.summary.successRate === null
    ? 0
    : (metrics.summary.failed / Math.max(metrics.summary.total, 1)) * 100;
  const ruleValues: Record<string, number> = {
    failureRate,
    averageLatencyMs: metrics.summary.averageLatencyMs ?? 0,
    toolFailureRate: metrics.tools.length
      ? metrics.tools.reduce((sum, tool) => sum + tool.failures, 0) /
        Math.max(metrics.tools.reduce((sum, tool) => sum + tool.executions, 0), 1) * 100
      : 0,
    ragFailureRate: metrics.rag.searches
      ? (metrics.rag.failures / metrics.rag.searches) * 100
      : 0,
    evaluationScore: metrics.evaluations[0]?.score ?? 100,
    pendingApprovals: metrics.summary.pendingApprovals,
  };

  for (const rule of rules) {
    const actual = ruleValues[rule.metric] ?? 0;
    if (evaluateRule(actual, rule)) {
      alerts.push({
        rule,
        actual,
        message: `${rule.name}: ${actual.toFixed(1)} ${rule.metric}`,
      });
    }
  }

  return alerts;
}

export async function createMonitoringAlert(
  userId: string,
  alert: {
    rule: MonitoringRule;
    actual: number;
    message: string;
    agentId?: string;
    executionId?: string;
  }
) {
  return MonitoringAlert.create({
    userId: new mongoose.Types.ObjectId(userId),
    ruleId: alert.rule.id,
    name: alert.rule.name,
    severity: alert.rule.severity,
    status: "OPEN",
    metric: alert.rule.metric,
    threshold: alert.rule.threshold,
    actual: alert.actual,
    message: alert.message,
    agentId: alert.agentId ? new mongoose.Types.ObjectId(alert.agentId) : undefined,
    executionId: alert.executionId ? new mongoose.Types.ObjectId(alert.executionId) : undefined,
  });
}

export async function updateMonitoringAlertStatus(
  userId: string,
  alertId: string,
  status: MonitoringAlertStatus,
  actorId?: string
) {
  if (!mongoose.isValidObjectId(alertId) || !mongoose.isValidObjectId(userId)) {
    throw new Error("Invalid monitoring alert or user.");
  }

  const alert = await MonitoringAlert.findOne({ _id: alertId, userId });
  if (!alert) return null;

  alert.status = status;
  if (status === "ACKNOWLEDGED") {
    alert.acknowledgedAt = new Date();
    alert.acknowledgedBy = actorId ? new mongoose.Types.ObjectId(actorId) : undefined;
  }
  if (status === "RESOLVED") {
    alert.resolvedAt = new Date();
    alert.resolvedBy = actorId ? new mongoose.Types.ObjectId(actorId) : undefined;
  }
  await alert.save();
  return alert;
}
