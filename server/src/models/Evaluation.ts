import mongoose, { Document, Schema, Types } from "mongoose";

export interface IEvaluationScores {
  relevance: number | null;
  grounding: number | null;
  completeness: number | null;
  toolCorrectness: number | null;
  policyAdherence: number | null;
}

export type EvaluationStatus = "GENERATED" | "REVIEWED";

export interface IEvaluation extends Document {
  executionId: Types.ObjectId;
  agentId: Types.ObjectId;
  userId: Types.ObjectId;
  evaluatorModel: string;
  scores: IEvaluationScores;
  overallScore: number;
  issues: string[];
  feedback: string;
  status: EvaluationStatus;
  reviewNote?: string;
  reviewedAt?: Date;
  reviewedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const evaluationSchema = new Schema<IEvaluation>(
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
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    evaluatorModel: { type: String, required: true },
    scores: {
      relevance: { type: Number, min: 0, max: 100, default: null },
      grounding: { type: Number, min: 0, max: 100, default: null },
      completeness: { type: Number, min: 0, max: 100, default: null },
      toolCorrectness: { type: Number, min: 0, max: 100, default: null },
      policyAdherence: { type: Number, min: 0, max: 100, default: null },
    },
    overallScore: { type: Number, required: true, min: 0, max: 100 },
    issues: { type: [String], default: [] },
    feedback: { type: String, required: true, maxlength: 4000 },
    status: {
      type: String,
      enum: ["GENERATED", "REVIEWED"],
      default: "GENERATED",
      index: true,
    },
    reviewNote: { type: String, default: "", maxlength: 2000 },
    reviewedAt: { type: Date },
    reviewedBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

evaluationSchema.index({ userId: 1, createdAt: -1 });
evaluationSchema.index({ userId: 1, executionId: 1, createdAt: -1 });

const Evaluation =
  mongoose.models.Evaluation ||
  mongoose.model<IEvaluation>("Evaluation", evaluationSchema);

export default Evaluation;