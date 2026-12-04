import mongoose, { Document, Schema, Types } from "mongoose";

export type AuditEventType =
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

export type AuditOutcome =
  | "SUCCESS"
  | "BLOCKED"
  | "PENDING"
  | "FAILED"
  | "INFO";

export type AuditRiskLevel = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export interface IAuditLog extends Document {
  eventType: AuditEventType;
  outcome: AuditOutcome;

  executionId?: Types.ObjectId;
  agentId?: Types.ObjectId;
  userId?: Types.ObjectId;
  toolId?: Types.ObjectId;

  agentName?: string;
  toolName?: string;
  action?: string;

  riskLevel?: AuditRiskLevel;
  requiresApproval?: boolean;

  inputSummary?: string;
  decisionReason?: string;
  metadata?: Record<string, unknown>;

  createdAt: Date;
  updatedAt: Date;
}

const auditLogSchema = new Schema<IAuditLog>(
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

    executionId: {
      type: Schema.Types.ObjectId,
      ref: "Execution",
      index: true,
    },

    agentId: {
      type: Schema.Types.ObjectId,
      ref: "Agent",
      index: true,
    },

    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      index: true,
    },

    toolId: {
      type: Schema.Types.ObjectId,
      ref: "Tool",
      index: true,
    },

    agentName: {
      type: String,
      trim: true,
    },

    toolName: {
      type: String,
      trim: true,
    },

    action: {
      type: String,
      trim: true,
    },

    riskLevel: {
      type: String,
      enum: ["LOW", "MEDIUM", "HIGH", "CRITICAL"],
    },

    requiresApproval: {
      type: Boolean,
    },

    inputSummary: {
      type: String,
      maxlength: 4000,
    },

    decisionReason: {
      type: String,
      maxlength: 2000,
    },

    metadata: {
      type: Schema.Types.Mixed,
      default: {},
    },
  },
  { timestamps: true }
);

auditLogSchema.index({ createdAt: -1 });
auditLogSchema.index({ executionId: 1, createdAt: -1 });
auditLogSchema.index({ agentId: 1, createdAt: -1 });

const AuditLog =
  mongoose.models.AuditLog ||
  mongoose.model<IAuditLog>("AuditLog", auditLogSchema);

export default AuditLog;
