import { ITool } from "../models/Tool";

export type PolicyRiskLevel = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export type PolicyDecision =
  | "ALLOW"
  | "REQUIRE_APPROVAL"
  | "BLOCK";

export interface PolicyEvaluation {
  decision: PolicyDecision;
  riskLevel: PolicyRiskLevel;
  requiresApproval: boolean;
  reason: string;
}

const RISK_ORDER: Record<PolicyRiskLevel, number> = {
  LOW: 1,
  MEDIUM: 2,
  HIGH: 3,
  CRITICAL: 4,
};

function normalizeRisk(value: unknown): PolicyRiskLevel {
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

/**
 * Deterministic governance decision.
 *
 * The LLM does not get to override this result.
 * Tool configuration and platform policy are evaluated independently.
 *
 * Current rules:
 * - Disabled tools are blocked.
 * - CRITICAL tools always require human approval.
 * - HIGH tools always require human approval.
 * - MEDIUM tools require approval when the tool explicitly requests it.
 * - LOW tools run automatically unless the tool explicitly requests approval.
 */
export function evaluateToolPolicy(tool: Pick<
  ITool,
  "status" | "riskLevel" | "requiresApproval"
>): PolicyEvaluation {
  if (tool.status !== "ACTIVE") {
    return {
      decision: "BLOCK",
      riskLevel: normalizeRisk(tool.riskLevel),
      requiresApproval: false,
      reason: "Tool is disabled and cannot be executed.",
    };
  }

  const riskLevel = normalizeRisk(tool.riskLevel);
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
