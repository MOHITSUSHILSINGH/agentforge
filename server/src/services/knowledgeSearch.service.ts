import mongoose from "mongoose";

import KnowledgeChunk from "../models/KnowledgeChunk";
import { generateEmbedding } from "./embedding.service";

const VECTOR_INDEX_NAME = "knowledge_chunk_vector_index";

export interface KnowledgeSearchResult {
  _id: mongoose.Types.ObjectId;
  knowledgeBaseId: mongoose.Types.ObjectId;
  documentId: mongoose.Types.ObjectId;
  chunkIndex: number;
  text: string;
  characterCount: number;
  tokenEstimate: number;
  embeddingModel?: string;
  score: number;
}

/**
 * Search one Knowledge Base semantically.
 *
 * Pipeline:
 *   user question
 *      ↓
 *   Ollama embedding
 *      ↓
 *   MongoDB $vectorSearch
 *      ↓
 *   top relevant chunks
 */
export async function searchKnowledgeBase({
  knowledgeBaseId,
  ownerId,
  query,
  limit = 5,
}: {
  knowledgeBaseId: string;
  ownerId: string;
  query: string;
  limit?: number;
}): Promise<KnowledgeSearchResult[]> {
  const cleanQuery = query.replace(/\s+/g, " ").trim();

  if (!cleanQuery) {
    throw new Error("Search query is required.");
  }

  if (!mongoose.Types.ObjectId.isValid(knowledgeBaseId)) {
    throw new Error("Invalid knowledge base ID.");
  }

  if (!mongoose.Types.ObjectId.isValid(ownerId)) {
    throw new Error("Invalid owner ID.");
  }

  const safeLimit = Math.min(
    Math.max(Math.floor(limit), 1),
    10
  );

  /**
   * Convert the customer's question into
   * the same vector space used for chunks.
   */
  const queryVector = await generateEmbedding(
    cleanQuery
  );

  /**
   * The current Knowledge Base index uses
   * 768-dimensional nomic-embed-text vectors.
   */
  if (queryVector.length !== 768) {
    throw new Error(
      `Unexpected query embedding dimension: ${queryVector.length}. Expected 768.`
    );
  }

  /**
   * Use a larger candidate pool than the final
   * number returned. MongoDB recommends a
   * numCandidates value much higher than limit
   * for ANN recall.
   */
  const numCandidates = Math.min(
    10000,
    Math.max(safeLimit * 20, 100)
  );

  const ownerObjectId =
    new mongoose.Types.ObjectId(ownerId);

  const knowledgeBaseObjectId =
    new mongoose.Types.ObjectId(
      knowledgeBaseId
     );

  const results =
    await KnowledgeChunk.aggregate<KnowledgeSearchResult>([
      {
        $vectorSearch: {
          index: VECTOR_INDEX_NAME,
          path: "embedding",
          queryVector,
          numCandidates,
          limit: safeLimit,
          filter: {
            $and: [
              {
                ownerId:
                  ownerObjectId,
              },
              {
                knowledgeBaseId:
                  knowledgeBaseObjectId,
              },
            ],
          },
        },
      },
      {
        $project: {
          _id: 1,
          knowledgeBaseId: 1,
          documentId: 1,
          chunkIndex: 1,
          text: 1,
          characterCount: 1,
          tokenEstimate: 1,
          embeddingModel: 1,
          score: {
            $meta: "vectorSearchScore",
          },
        },
      },
    ]);

  return results;
}
