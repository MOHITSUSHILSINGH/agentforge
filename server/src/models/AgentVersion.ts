import mongoose, { Schema, Types } from "mongoose";

export interface IAgentVersion {
  agentId: Types.ObjectId;
  versionNumber: number;
  name: string;
  description: string;
  instructions: string;
  model: string;
  temperature: number;
  status: string;
  riskLevel: string;
  tools: Types.ObjectId[];
  knowledgeBaseIds: Types.ObjectId[];
  changeNotes: string;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const agentVersionSchema = new Schema<IAgentVersion>(
  {
    agentId: {
      type: Schema.Types.ObjectId,
      ref: "Agent",
      required: true,
      index: true,
      immutable: true,
    },
    versionNumber: { type: Number, required: true, min: 1, immutable: true },
    name: { type: String, required: true, immutable: true },
    description: { type: String, default: "", immutable: true },
    instructions: { type: String, required: true, immutable: true },
    model: { type: String, required: true, immutable: true },
    temperature: { type: Number, required: true, immutable: true },
    status: { type: String, required: true, immutable: true },
    riskLevel: { type: String, required: true, immutable: true },
    tools: {
      type: [{ type: Schema.Types.ObjectId, ref: "Tool" }],
      default: [],
      immutable: true,
    },
    knowledgeBaseIds: {
      type: [{ type: Schema.Types.ObjectId, ref: "KnowledgeBase" }],
      default: [],
      immutable: true,
    },
    changeNotes: { type: String, default: "", maxlength: 1000, immutable: true },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },
  },
  { timestamps: true }
);

agentVersionSchema.index({ agentId: 1, versionNumber: 1 }, { unique: true });

const AgentVersion =
  mongoose.models.AgentVersion ||
  mongoose.model<IAgentVersion>("AgentVersion", agentVersionSchema);

export default AgentVersion;
