import mongoose, { Schema, model } from "mongoose";

const knowledgeChunkSchema = new Schema(
  {
    knowledgeBaseId: {
      type: Schema.Types.ObjectId,
      required: true,
      index: true,
    },

    documentId: {
      type: Schema.Types.ObjectId,
      required: true,
      index: true,
    },

    ownerId: {
      type: Schema.Types.ObjectId,
      required: true,
      index: true,
    },

    chunkIndex: {
      type: Number,
      required: true,
    },

    text: {
      type: String,
      required: true,
    },

    characterCount: {
      type: Number,
    },

    tokenEstimate: {
      type: Number,
    },

    embedding: {
      type: [Number],
    },

    embeddingModel: {
      type: String,
    },

    embeddedAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
  }
);

knowledgeChunkSchema.index(
  {
    documentId: 1,
    chunkIndex: 1,
  },
  {
    unique: true,
  }
);

knowledgeChunkSchema.index({
  knowledgeBaseId: 1,
  chunkIndex: 1,
});

knowledgeChunkSchema.index({
  ownerId: 1,
  documentId: 1,
});

const KnowledgeChunk =
  mongoose.models.KnowledgeChunk ||
  model("KnowledgeChunk", knowledgeChunkSchema);

export default KnowledgeChunk;