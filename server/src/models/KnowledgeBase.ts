import { Document, Schema, model, Types } from "mongoose";

export type KnowledgeBaseStatus = "ACTIVE" | "ARCHIVED";

export interface IKnowledgeBase extends Document {
  name: string;
  description: string;
  ownerId: Types.ObjectId;
  status: KnowledgeBaseStatus;
  documentCount: number;
  chunkCount: number;
  createdAt: Date;
  updatedAt: Date;
}

const knowledgeBaseSchema = new Schema<IKnowledgeBase>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 120,
    },

    description: {
      type: String,
      default: "",
      trim: true,
      maxlength: 500,
    },

    ownerId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    status: {
      type: String,
      enum: ["ACTIVE", "ARCHIVED"],
      default: "ACTIVE",
      index: true,
    },

    documentCount: {
      type: Number,
      default: 0,
      min: 0,
    },

    chunkCount: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
  }
);

knowledgeBaseSchema.index({
  ownerId: 1,
  createdAt: -1,
});

const KnowledgeBase = model<IKnowledgeBase>(
  "KnowledgeBase",
  knowledgeBaseSchema
);

export default KnowledgeBase;
