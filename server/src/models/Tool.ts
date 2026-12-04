import { Schema, model, Document } from "mongoose";

export type ToolType =
  | "API"
  | "DATABASE"
  | "FUNCTION"
  | "WEBHOOK";

export type ToolStatus =
  | "ACTIVE"
  | "DISABLED";

export interface ITool extends Document {
  name: string;
  description: string;
  type: ToolType;
  endpoint: string;
  method: string;
  status: ToolStatus;
  requiresApproval: boolean;
  riskLevel: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  createdAt: Date;
  updatedAt: Date;
}

const toolSchema = new Schema<ITool>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },

    description: {
      type: String,
      default: "",
      trim: true,
      maxlength: 500,
    },

    type: {
      type: String,
      enum: [
        "API",
        "DATABASE",
        "FUNCTION",
        "WEBHOOK",
      ],
      default: "API",
    },

    endpoint: {
      type: String,
      default: "",
      trim: true,
    },

    method: {
      type: String,
      enum: [
        "GET",
        "POST",
        "PUT",
        "PATCH",
        "DELETE",
      ],
      default: "GET",
    },

    status: {
      type: String,
      enum: [
        "ACTIVE",
        "DISABLED",
      ],
      default: "ACTIVE",
    },

    requiresApproval: {
      type: Boolean,
      default: false,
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
  },
  {
    timestamps: true,
  }
);

const Tool = model<ITool>(
  "Tool",
  toolSchema
);

export default Tool;