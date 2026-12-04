import mongoose, { Document, Schema, Types } from "mongoose";

export type WorkflowRunStatus =
  | "QUEUED"
  | "RUNNING"
  | "WAITING_APPROVAL"
  | "COMPLETED"
  | "FAILED"
  | "CANCELLED";

export type WorkflowStepRunStatus =
  | "QUEUED"
  | "RUNNING"
  | "WAITING_APPROVAL"
  | "COMPLETED"
  | "FAILED"
  | "BLOCKED";

export interface IWorkflowStepRun {
  stepId?: Types.ObjectId;
  stepIndex: number;
  name: string;
  agentId: Types.ObjectId;
  toolId?: Types.ObjectId;
  executionId?: Types.ObjectId;
  status: WorkflowStepRunStatus;
  input: string;
  output?: string;
  error?: string;
  startedAt?: Date;
  completedAt?: Date;
}

export interface IWorkflowRun extends Document {
  workflowId: Types.ObjectId;
  userId: Types.ObjectId;
  workflowName: string;
  status: WorkflowRunStatus;
  input: string;
  currentStepIndex: number;
  stepRuns: IWorkflowStepRun[];
  finalOutput?: string;
  error?: string;
  createdAt: Date;
  updatedAt: Date;
  startedAt?: Date;
  completedAt?: Date;
}

const workflowStepRunSchema = new Schema<IWorkflowStepRun>(
  {
    stepId: { type: Schema.Types.ObjectId },
    stepIndex: { type: Number, required: true, min: 0 },
    name: { type: String, required: true, trim: true },
    agentId: { type: Schema.Types.ObjectId, ref: "Agent", required: true },
    toolId: { type: Schema.Types.ObjectId, ref: "Tool" },
    executionId: { type: Schema.Types.ObjectId, ref: "Execution" },
    status: {
      type: String,
      enum: [
        "QUEUED",
        "RUNNING",
        "WAITING_APPROVAL",
        "COMPLETED",
        "FAILED",
        "BLOCKED",
      ],
      default: "QUEUED",
      required: true,
    },
    input: { type: String, required: true, maxlength: 12000 },
    output: { type: String, maxlength: 16000 },
    error: { type: String, maxlength: 4000 },
    startedAt: { type: Date },
    completedAt: { type: Date },
  },
  { _id: false }
);

const workflowRunSchema = new Schema<IWorkflowRun>(
  {
    workflowId: {
      type: Schema.Types.ObjectId,
      ref: "Workflow",
      required: true,
      index: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    workflowName: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: [
        "QUEUED",
        "RUNNING",
        "WAITING_APPROVAL",
        "COMPLETED",
        "FAILED",
        "CANCELLED",
      ],
      default: "QUEUED",
      index: true,
    },
    input: { type: String, required: true, maxlength: 12000 },
    currentStepIndex: { type: Number, default: 0, min: 0 },
    stepRuns: { type: [workflowStepRunSchema], default: [] },
    finalOutput: { type: String, maxlength: 16000 },
    error: { type: String, maxlength: 4000 },
    startedAt: { type: Date },
    completedAt: { type: Date },
  },
  { timestamps: true }
);

workflowRunSchema.index({ workflowId: 1, createdAt: -1 });
workflowRunSchema.index({ userId: 1, createdAt: -1 });
workflowRunSchema.index({ status: 1, updatedAt: -1 });

const WorkflowRun =
  mongoose.models.WorkflowRun ||
  mongoose.model<IWorkflowRun>("WorkflowRun", workflowRunSchema);

export default WorkflowRun;
