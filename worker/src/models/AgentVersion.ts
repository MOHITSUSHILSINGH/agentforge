import mongoose from "mongoose";

const agentVersionSchema = new mongoose.Schema(
  {
    agentId: { type: mongoose.Schema.Types.ObjectId, ref: "Agent", required: true },
    versionNumber: { type: Number, required: true },
    name: { type: String, required: true },
    description: { type: String, default: "" },
    instructions: { type: String, default: "" },
    model: { type: String, required: true },
    temperature: { type: Number, default: 0.7 },
    status: { type: String, required: true },
    riskLevel: { type: String, required: true },
    tools: [{ type: mongoose.Schema.Types.ObjectId, ref: "Tool" }],
    knowledgeBaseIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "KnowledgeBase" }],
    changeNotes: { type: String, default: "" },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

const AgentVersion =
  mongoose.models.AgentVersion ||
  mongoose.model("AgentVersion", agentVersionSchema);

export default AgentVersion;
