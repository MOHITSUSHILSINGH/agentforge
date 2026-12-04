import { Schema, model } from "mongoose";

const agentSchema = new Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },

    description: {
      type: String,
      default: "",
    },

    instructions: {
      type: String,
      default: "",
    },

    model: {
      type: String,
      default: "gpt-4o-mini",
    },

    temperature: {
      type: Number,
      default: 0.7,
      min: 0,
      max: 2,
    },

    status: {
      type: String,
      enum: [
        "DRAFT",
        "ACTIVE",
        "PAUSED",
      ],
      default: "DRAFT",
    },

    riskLevel: {
      type: String,
      enum: [
        "LOW",
        "MEDIUM",
        "HIGH",
        "CRITICAL",
      ],
      default: "LOW",
    },

    tools: [
      {
        type: Schema.Types.ObjectId,
        ref: "Tool",
      },
    ],

    knowledgeBaseIds: [
      {
        type: Schema.Types.ObjectId,
        ref: "KnowledgeBase",
      },
    ],

    currentVersionId: {
      type: Schema.Types.ObjectId,
      ref: "AgentVersion",
      default: null,
    },

    versionNumber: {
      type: Number,
      default: 0,
      min: 0,
    },
  },

  {
    timestamps: true,
  }
);

export const Agent = model(
  "Agent",
  agentSchema
);