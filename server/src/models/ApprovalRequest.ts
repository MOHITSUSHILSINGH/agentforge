import mongoose, { Document, Schema, Types } from "mongoose";

export type ApprovalRequestStatus =
  | "PENDING"
  | "APPROVED"
  | "REJECTED"
  | "CANCELLED";

export type ApprovalRiskLevel =
  | "LOW"
  | "MEDIUM"
  | "HIGH"
  | "CRITICAL";

export interface IApprovalRequest extends Document {
  executionId: Types.ObjectId;
  agentId: Types.ObjectId;
  toolId: Types.ObjectId;

  requestedBy: Types.ObjectId;
  reviewedBy?: Types.ObjectId;

  status: ApprovalRequestStatus;

  riskLevel: ApprovalRiskLevel;
  toolName: string;
  agentName: string;

  inputSummary: string;
  decisionReason: string;

  reviewComment?: string;

  createdAt: Date;
  updatedAt: Date;

  reviewedAt?: Date;
  consumedAt?: Date;
}

const approvalRequestSchema =
  new Schema<IApprovalRequest>(
    {
      executionId: {
        type: Schema.Types.ObjectId,
        ref: "Execution",
        required: true,
        index: true,
      },
      agentId: {
        type: Schema.Types.ObjectId,
        ref: "Agent",
        required: true,
        index: true,
      },
      toolId: {
        type: Schema.Types.ObjectId,
        ref: "Tool",
        required: true,
        index: true,
      },
      requestedBy: {
        type: Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true,
      },
      reviewedBy: {
        type: Schema.Types.ObjectId,
        ref: "User",
      },
      status: {
        type: String,
        enum: [
          "PENDING",
          "APPROVED",
          "REJECTED",
          "CANCELLED",
        ],
        default: "PENDING",
        index: true,
      },
      riskLevel: {
        type: String,
        enum: [
          "LOW",
          "MEDIUM",
          "HIGH",
          "CRITICAL",
        ],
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

approvalRequestSchema.index({
  status: 1,
  createdAt: -1,
});

approvalRequestSchema.index({
  executionId: 1,
  status: 1,
});

const ApprovalRequest =
  mongoose.models.ApprovalRequest ||
  mongoose.model<IApprovalRequest>(
    "ApprovalRequest",
    approvalRequestSchema
  );

export default ApprovalRequest;
