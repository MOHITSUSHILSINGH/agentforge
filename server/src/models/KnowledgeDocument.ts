import { Document, Schema, model, Types } from "mongoose";

export type KnowledgeDocumentStatus =
  | "UPLOADING"
  | "PROCESSING"
  | "READY"
  | "FAILED";

export type KnowledgeDocumentSourceType =
  | "PDF"
  | "DOCX"
  | "TXT";

export interface IKnowledgeDocument extends Document {
  knowledgeBaseId: Types.ObjectId;
  ownerId: Types.ObjectId;
  name: string;
  originalName: string;
  sourceType: KnowledgeDocumentSourceType;
  mimeType: string;
  sizeBytes: number;
  storagePath: string;
  status: KnowledgeDocumentStatus;
  extractedTextLength: number;
  chunkCount: number;
  error?: string;
  createdAt: Date;
  updatedAt: Date;
}

const knowledgeDocumentSchema = new Schema<IKnowledgeDocument>(
  {
    knowledgeBaseId: {
      type: Schema.Types.ObjectId,
      ref: "KnowledgeBase",
      required: true,
      index: true,
    },

    ownerId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 180,
    },

    originalName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 180,
    },

    sourceType: {
      type: String,
      enum: ["PDF", "DOCX", "TXT"],
      required: true,
    },

    mimeType: {
      type: String,
      default: "",
      trim: true,
      maxlength: 150,
    },

    sizeBytes: {
      type: Number,
      default: 0,
      min: 0,
    },

    /*
     * This is intentionally a server-side path.
     * We will populate it during the upload/ingestion step.
     */
    storagePath: {
      type: String,
      default: "",
      trim: true,
    },

    status: {
      type: String,
      enum: [
        "UPLOADING",
        "PROCESSING",
        "READY",
        "FAILED",
      ],
      default: "UPLOADING",
      index: true,
    },

    extractedTextLength: {
      type: Number,
      default: 0,
      min: 0,
    },

    chunkCount: {
      type: Number,
      default: 0,
      min: 0,
    },

    error: {
      type: String,
      default: "",
      trim: true,
      maxlength: 2000,
    },
  },
  {
    timestamps: true,
  }
);

knowledgeDocumentSchema.index({
  knowledgeBaseId: 1,
  createdAt: -1,
});

knowledgeDocumentSchema.index({
  ownerId: 1,
  status: 1,
});

const KnowledgeDocument = model<IKnowledgeDocument>(
  "KnowledgeDocument",
  knowledgeDocumentSchema
);

export default KnowledgeDocument;
