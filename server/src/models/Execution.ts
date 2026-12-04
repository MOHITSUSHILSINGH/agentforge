import { Schema, model, Document } from "mongoose";

export type ExecutionStatus =
  | "QUEUED"
  | "RUNNING"
  | "COMPLETED"
  | "FAILED"
  | "BLOCKED"
  | "WAITING_APPROVAL";

export interface IExecution extends Document {
  agentId: Schema.Types.ObjectId;
  agentVersionId?: Schema.Types.ObjectId;
  userId: Schema.Types.ObjectId;

  input: string;

  output?: string;

  status: ExecutionStatus;

  error?: string;

  promptTokens?: number;

  completionTokens?: number;

  estimatedCost?: number;

  modelName?: string;

  pricing?: {
    model: string;
    inputCostPerMillion: number;
    outputCostPerMillion: number;
    currency: string;
  };

  startedAt?: Date;

  completedAt?: Date;

  createdAt: Date;

  updatedAt: Date;
}

const executionSchema = new Schema<IExecution>(
  {
    agentId: {
      type: Schema.Types.ObjectId,
      ref: "Agent",
      required: true,
      index: true,
    },

    agentVersionId: {
      type: Schema.Types.ObjectId,
      ref: "AgentVersion",
      index: true,
    },

    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    input: {
      type: String,
      required: true,
      trim: true,
      maxlength: 10000,
    },

    output: {
      type: String,
      default: "",
    },

    status: {
      type: String,
      enum: [
        "QUEUED",
        "RUNNING",
        "COMPLETED",
        "FAILED",
        "BLOCKED",
        "WAITING_APPROVAL",
      ],
      default: "QUEUED",
      index: true,
    },

    error: {
      type: String,
      default: "",
    },

    promptTokens: {
      type: Number,
      min: 0,
    },

    completionTokens: {
      type: Number,
      min: 0,
    },

    estimatedCost: {
      type: Number,
      min: 0,
    },

    modelName: {
      type: String,
      trim: true,
    },

    pricing: {
      model: { type: String, required: true },
      inputCostPerMillion: { type: Number, required: true, min: 0 },
      outputCostPerMillion: { type: Number, required: true, min: 0 },
      currency: { type: String, required: true },
    },

    startedAt: {
      type: Date,
    },

    completedAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
  }
);

const Execution = model<IExecution>(
  "Execution",
  executionSchema
);

export default Execution;