import mongoose, { Document, Schema, Types } from "mongoose";

export type WorkflowStatus = "DRAFT" | "ACTIVE" | "PAUSED";
export type WorkflowTrigger = "MANUAL" | "SCHEDULED" | "EVENT";

export interface IWorkflowStep {
  _id: Types.ObjectId;
  name: string;
  agentId: Types.ObjectId;
  toolId?: Types.ObjectId;
  inputTemplate?: string;
  continueOnError: boolean;
}

export interface IWorkflow extends Document {
  name: string;
  description: string;
  status: WorkflowStatus;
  triggerType: WorkflowTrigger;
  steps: IWorkflowStep[];
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const workflowStepSchema = new Schema<IWorkflowStep>(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
    agentId: { type: Schema.Types.ObjectId, ref: "Agent", required: true },
    toolId: { type: Schema.Types.ObjectId, ref: "Tool" },
    inputTemplate: { type: String, default: "", trim: true, maxlength: 4000 },
    continueOnError: { type: Boolean, default: false },
  },
  { _id: true }
);

const workflowSchema = new Schema<IWorkflow>(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 150 },
    description: { type: String, default: "", trim: true, maxlength: 1000 },
    status: {
      type: String,
      enum: ["DRAFT", "ACTIVE", "PAUSED"],
      default: "DRAFT",
      index: true,
    },
    triggerType: {
      type: String,
      enum: ["MANUAL", "SCHEDULED", "EVENT"],
      default: "MANUAL",
      index: true,
    },
    steps: {
      type: [workflowStepSchema],
      default: [],
      validate: {
        validator: (value: IWorkflowStep[]) => value.length <= 30,
        message: "A workflow can contain at most 30 steps.",
      },
    },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  },
  { timestamps: true }
);

const Workflow =
  mongoose.models.Workflow || mongoose.model<IWorkflow>("Workflow", workflowSchema);

export default Workflow;
