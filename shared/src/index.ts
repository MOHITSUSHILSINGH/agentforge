export type UserRole = "OWNER" | "ADMIN" | "DEVELOPER" | "VIEWER";

export type AgentStatus = "DRAFT" | "ACTIVE" | "PAUSED";

export type GovernanceDecision = "ALLOW" | "BLOCK" | "REQUIRE_APPROVAL";

export type RiskLevel = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export interface AgentSummary {
  id: string;
  name: string;
  description?: string;
  status: AgentStatus;
  model: string;
  riskLevel: RiskLevel;
}

export interface ExecutionEvent {
  executionId: string;
  type: "STARTED" | "TOOL_REQUEST" | "GOVERNANCE" | "TOOL_RESULT" | "COMPLETED" | "FAILED";
  message: string;
  timestamp: string;
}

export interface GovernanceResult {
  decision: GovernanceDecision;
  riskScore: number;
  riskLevel: RiskLevel;
  reason: string;
}
