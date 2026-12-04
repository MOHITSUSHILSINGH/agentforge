import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { PDFParse } from "pdf-parse";
import mammoth from "mammoth";

import KnowledgeBase from "../models/KnowledgeBase";
import KnowledgeDocument from "../models/KnowledgeDocument";
import KnowledgeChunk from "../models/KnowledgeChunk";

import {
  generateEmbeddings,
  getEmbeddingModelName,
} from "./embedding.service";

const CHUNK_SIZE = 1200;
const CHUNK_OVERLAP = 200;

/**
 * Normalize extracted document text.
 */
function normalizeText(text: string): string {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

/**
 * Simple token estimate.
 */
function estimateTokens(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

/**
 * Split document text into overlapping chunks.
 */
export function chunkText(
  text: string,
  chunkSize = CHUNK_SIZE,
  overlap = CHUNK_OVERLAP
): string[] {
  const normalized = normalizeText(text);

  if (!normalized) {
    return [];
  }

  if (chunkSize <= overlap) {
    throw new Error(
      "Chunk size must be greater than chunk overlap."
    );
  }

  const chunks: string[] = [];

  let start = 0;

  while (start < normalized.length) {
    let end = Math.min(
      start + chunkSize,
      normalized.length
    );

    /**
     * Try to end at a word boundary rather than cutting
     * directly through a word.
     */
    if (end < normalized.length) {
      const boundary = normalized.lastIndexOf(" ", end);

      if (
        boundary >
        start + Math.floor(chunkSize * 0.6)
      ) {
        end = boundary;
      }
    }

    const chunk = normalized
      .slice(start, end)
      .trim();

    if (chunk) {
      chunks.push(chunk);
    }

    if (end >= normalized.length) {
      break;
    }

    /**
     * Overlap keeps context between adjacent chunks.
     */
    const nextStart = Math.max(
      end - overlap,
      start + 1
    );

    start = nextStart;
  }

  return chunks;
}

/**
 * Extract text from PDF.
 */
async function extractPdfText(
  buffer: Buffer
): Promise<string> {
  const parser = new PDFParse({
    data: buffer,
  });

  try {
    const result = await parser.getText();

    return result.text || "";
  } finally {
    await parser.destroy();
  }
}

/**
 * Extract text from DOCX.
 */
async function extractDocxText(
  buffer: Buffer
): Promise<string> {
  const result = await mammoth.extractRawText({
    buffer,
  });

  return result.value || "";
}

/**
 * Extract text from TXT.
 */
function extractTxtText(
  buffer: Buffer
): string {
  return buffer.toString("utf8");
}

/**
 * Main document text extraction function.
 */
export async function extractDocumentText(
  sourceType: "PDF" | "DOCX" | "TXT",
  buffer: Buffer
): Promise<string> {
  switch (sourceType) {
    case "PDF":
      return extractPdfText(buffer);

    case "DOCX":
      return extractDocxText(buffer);

    case "TXT":
      return extractTxtText(buffer);

    default:
      throw new Error(
        `Unsupported source type: ${sourceType}`
      );
  }
}

/**
 * Determine source type from file extension.
 */
function sourceTypeFromExtension(
  extension: string
): "PDF" | "DOCX" | "TXT" {
  switch (extension.toLowerCase()) {
    case ".pdf":
      return "PDF";

    case ".docx":
      return "DOCX";

    case ".txt":
      return "TXT";

    default:
      throw new Error(
        "Only PDF, DOCX and TXT documents are supported."
      );
  }
}

/**
 * Make uploaded filenames safe.
 */
function safeFileName(
  originalName: string
): string {
  const extension = path.extname(originalName);

  const baseName = path
    .basename(
      originalName,
      extension
    )
    .replace(
      /[^a-zA-Z0-9-_]+/g,
      "-"
    )
    .replace(
      /^-+|-+$/g,
      ""
    )
    .slice(0, 100);

  return `${
    baseName || "document"
  }${extension.toLowerCase()}`;
}

/**
 * Save original uploaded file.
 */
async function saveOriginalFile(
  ownerId: string,
  documentId: string,
  originalName: string,
  buffer: Buffer
): Promise<string> {
  const extension = path
    .extname(originalName)
    .toLowerCase();

  const safeName = safeFileName(
    `document${extension}`
  );

  const directory = path.join(
    process.cwd(),
    "uploads",
    "knowledge",
    ownerId
  );

  await mkdir(
    directory,
    {
      recursive: true,
    }
  );

  const filePath = path.join(
    directory,
    `${documentId}-${safeName}`
  );

  await writeFile(
    filePath,
    buffer
  );

  return path.relative(
    process.cwd(),
    filePath
  );
}

/**
 * Safely remove an uploaded file.
 */
async function safeRemove(
  relativePath?: string
) {
  if (!relativePath) {
    return;
  }

  try {
    await unlink(
      path.resolve(
        process.cwd(),
        relativePath
      )
    );
  } catch {
    // File may already be absent.
  }
}

/**
 * Ingest a Knowledge Base document.
 *
 * Pipeline:
 *
 * Upload
 *   ↓
 * Save original file
 *   ↓
 * Extract text
 *   ↓
 * Chunk text
 *   ↓
 * Generate Ollama embeddings
 *   ↓
 * Store text + vectors
 *   ↓
 * Mark document READY
 */
export async function ingestKnowledgeDocument({
  documentId,
  ownerId,
  knowledgeBaseId,
  originalName,
  buffer,
}: {
  documentId: string;
  ownerId: string;
  knowledgeBaseId: string;
  originalName: string;
  buffer: Buffer;
}) {
  const extension =
    path.extname(
      originalName
    ).toLowerCase();

  const sourceType =
    sourceTypeFromExtension(
      extension
    );

  let storagePath = "";

  try {
    /**
     * Save original file.
     */
    storagePath =
      await saveOriginalFile(
        ownerId,
        documentId,
        originalName,
        buffer
      );

    /**
     * Mark document as processing.
     */
    await KnowledgeDocument.findOneAndUpdate(
      {
        _id: documentId,
        ownerId,
      },
      {
        status: "PROCESSING",
        storagePath,
      },
      {
        runValidators: true,
      }
    );

    /**
     * Extract text.
     */
    const extractedText =
      normalizeText(
        await extractDocumentText(
          sourceType,
          buffer
        )
      );

    if (!extractedText) {
      throw new Error(
        "No readable text was extracted from the document."
      );
    }

    /**
     * Create chunks.
     */
    const chunks =
      chunkText(
        extractedText
      );

    if (chunks.length === 0) {
      throw new Error(
        "The document did not produce any usable text chunks."
      );
    }

    /**
     * Generate embeddings for every chunk.
     *
     * Ollama:
     * nomic-embed-text
     */
    const embeddings =
      await generateEmbeddings(
        chunks
      );

    /**
     * Ensure one embedding exists
     * for every chunk.
     */
    if (
      embeddings.length !==
      chunks.length
    ) {
      throw new Error(
        `Embedding count mismatch. Expected ${chunks.length}, received ${embeddings.length}.`
      );
    }

    const embeddingModel =
      getEmbeddingModelName();

    const embeddedAt =
      new Date();

    /**
     * Determine vector dimension.
     *
     * nomic-embed-text returns a
     * vector with 768 dimensions.
     */
    const embeddingDimension =
      embeddings[0]?.length ?? 0;

    if (
      embeddingDimension === 0
    ) {
      throw new Error(
        "Embedding model returned an empty vector."
      );
    }

    /**
     * Make sure every chunk has
     * the same vector dimension.
     */
    const hasInconsistentDimensions =
      embeddings.some(
        (embedding) =>
          embedding.length !==
          embeddingDimension
      );

    if (
      hasInconsistentDimensions
    ) {
      throw new Error(
        "Embedding vectors have inconsistent dimensions."
      );
    }

    /**
     * Remove old chunks when
     * reprocessing the same document.
     */
    await KnowledgeChunk.deleteMany(
      {
        documentId,
        ownerId,
      }
    );

    /**
     * Store:
     *
     * text
     * chunk metadata
     * embedding vector
     * embedding model
     * embedding timestamp
     */
    await KnowledgeChunk.insertMany(
      chunks.map(
        (
          text,
          chunkIndex
        ) => ({
          knowledgeBaseId,

          documentId,

          ownerId,

          chunkIndex,

          text,

          characterCount:
            text.length,

          tokenEstimate:
            estimateTokens(
              text
            ),

          embedding:
            embeddings[
              chunkIndex
            ],

          embeddingModel,

          embeddedAt,
        })
      )
    );

    /**
     * Mark document READY.
     */
    const updatedDocument =
      await KnowledgeDocument.findOneAndUpdate(
        {
          _id: documentId,
          ownerId,
        },
        {
          sourceType,

          status: "READY",

          extractedTextLength:
            extractedText.length,

          chunkCount:
            chunks.length,

          error: "",

          storagePath,
        },
        {
          returnDocument:
            "after",

          runValidators:
            true,
        }
      );

    if (!updatedDocument) {
      throw new Error(
        "Knowledge document disappeared during ingestion."
      );
    }

    /**
     * Recalculate Knowledge Base
     * document counter.
     */
    const documentCount =
      await KnowledgeDocument.countDocuments(
        {
          knowledgeBaseId,
          ownerId,
        }
      );

    /**
     * Recalculate Knowledge Base
     * chunk counter.
     */
    const chunkCount =
      await KnowledgeChunk.countDocuments(
        {
          knowledgeBaseId,
          ownerId,
        }
      );

    /**
     * Update Knowledge Base stats.
     */
    await KnowledgeBase.findOneAndUpdate(
      {
        _id: knowledgeBaseId,
        ownerId,
      },
      {
        documentCount,
        chunkCount,
      },
      {
        runValidators:
          true,
      }
    );

    /**
     * Return useful ingestion
     * information to controller.
     */
    return {
      document:
        updatedDocument,

      extractedTextLength:
        extractedText.length,

      chunkCount:
        chunks.length,

      embeddingModel,

      embeddingDimension,
    };
  } catch (error) {
    /**
     * Convert unknown errors
     * into a readable message.
     */
    const message =
      error instanceof Error
        ? error.message
        : "Document ingestion failed.";

    /**
     * Mark document FAILED.
     */
    await KnowledgeDocument.findOneAndUpdate(
      {
        _id: documentId,
        ownerId,
      },
      {
        status: "FAILED",

        error:
          message.slice(
            0,
            2000
          ),

        storagePath,
      }
    );

    /**
     * Remove chunks generated
     * before the failure.
     */
    await KnowledgeChunk.deleteMany(
      {
        documentId,
        ownerId,
      }
    );

    /**
     * Remove uploaded file when
     * ingestion fails.
     */
    if (storagePath) {
      await safeRemove(
        storagePath
      );
    }

    throw error;
  }
}

/**
 * Delete a Knowledge Base document
 * together with its chunks and
 * stored original file.
 */
export async function deleteKnowledgeDocumentData({
  documentId,
  ownerId,
}: {
  documentId: string;
  ownerId: string;
}) {
  const document =
    await KnowledgeDocument.findOne(
      {
        _id: documentId,
        ownerId,
      }
    );

  if (!document) {
    return null;
  }

  /**
   * Delete semantic chunks.
   */
  await KnowledgeChunk.deleteMany(
    {
      documentId,
      ownerId,
    }
  );

  /**
   * Delete original file.
   */
  await safeRemove(
    document.storagePath
  );

  /**
   * Delete document record.
   */
  await KnowledgeDocument.deleteOne(
    {
      _id: documentId,
      ownerId,
    }
  );

  /**
   * Recalculate document count.
   */
  const documentCount =
    await KnowledgeDocument.countDocuments(
      {
        knowledgeBaseId:
          document.knowledgeBaseId,

        ownerId,
      }
    );

  /**
   * Recalculate chunk count.
   */
  const chunkCount =
    await KnowledgeChunk.countDocuments(
      {
        knowledgeBaseId:
          document.knowledgeBaseId,

        ownerId,
      }
    );

  /**
   * Update Knowledge Base stats.
   */
  await KnowledgeBase.findOneAndUpdate(
    {
      _id:
        document.knowledgeBaseId,

      ownerId,
    },
    {
      documentCount,

      chunkCount,
    }
  );

  return document;
}