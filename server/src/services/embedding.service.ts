/**
 * AgentForge - Ollama Embedding Service
 *
 * This service generates embeddings for:
 * 1. Knowledge Base chunks
 * 2. Search queries
 *
 * Ollama:
 *   http://localhost:11434
 *
 * Embedding model:
 *   nomic-embed-text
 */

const OLLAMA_BASE_URL =
  process.env.OLLAMA_BASE_URL?.trim() ||
  "http://127.0.0.1:11434";

const OLLAMA_EMBEDDING_MODEL =
  process.env.OLLAMA_EMBEDDING_MODEL?.trim() ||
  "nomic-embed-text";

const EMBEDDING_TIMEOUT_MS = 60000;

interface OllamaEmbedResponse {
  model?: string;
  embeddings?: number[][];
  error?: string;
}

/**
 * Build the Ollama embedding endpoint.
 */
function getEmbedUrl(): string {
  return `${OLLAMA_BASE_URL.replace(/\/+$/, "")}/api/embed`;
}

/**
 * Generate one embedding vector.
 */
export async function generateEmbedding(
  text: string
): Promise<number[]> {
  const cleanedText = text
    .replace(/\s+/g, " ")
    .trim();

  if (!cleanedText) {
    throw new Error(
      "Cannot generate an embedding for empty text."
    );
  }

  const controller = new AbortController();

  const timeout = setTimeout(() => {
    controller.abort();
  }, EMBEDDING_TIMEOUT_MS);

  try {
    const response = await fetch(
      getEmbedUrl(),
      {
        method: "POST",

        headers: {
          "Content-Type":
            "application/json",
        },

        body: JSON.stringify({
          model:
            OLLAMA_EMBEDDING_MODEL,

          input:
            cleanedText,
        }),

        signal:
          controller.signal,
      }
    );

    const rawText =
      await response.text();

    let data: OllamaEmbedResponse;

    try {
      data =
        JSON.parse(
          rawText
        ) as OllamaEmbedResponse;
    } catch {
      throw new Error(
        `Ollama returned invalid JSON (HTTP ${response.status}).`
      );
    }

    if (!response.ok) {
      throw new Error(
        data.error ||
          `Ollama request failed with HTTP ${response.status}.`
      );
    }

    if (
      !Array.isArray(
        data.embeddings
      ) ||
      data.embeddings.length === 0
    ) {
      throw new Error(
        "Ollama response did not contain an embedding."
      );
    }

    const embedding =
      data.embeddings[0];

    if (
      !Array.isArray(
        embedding
      ) ||
      embedding.length === 0
    ) {
      throw new Error(
        "Ollama returned an invalid embedding vector."
      );
    }

    if (
      !embedding.every(
        (value) =>
          Number.isFinite(value)
      )
    ) {
      throw new Error(
        "Embedding vector contains invalid numeric values."
      );
    }

    return embedding;
  } catch (error) {
    if (
      error instanceof Error &&
      error.name ===
        "AbortError"
    ) {
      throw new Error(
        `Ollama embedding request timed out after ${EMBEDDING_TIMEOUT_MS} ms.`
      );
    }

    if (
      error instanceof TypeError &&
      /fetch failed/i.test(
        error.message
      )
    ) {
      throw new Error(
        `Could not connect to Ollama at ${OLLAMA_BASE_URL}. Make sure Ollama is running.`
      );
    }

    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Generate embeddings for multiple text chunks.
 *
 * Ollama /api/embed accepts an array
 * in the input field and returns one
 * embedding vector for each item.
 */
export async function generateEmbeddings(
  texts: string[]
): Promise<number[][]> {
  const cleanedTexts =
    texts
      .map((text) =>
        text
          .replace(/\s+/g, " ")
          .trim()
      )
      .filter(Boolean);

  if (
    cleanedTexts.length === 0
  ) {
    return [];
  }

  const controller =
    new AbortController();

  const timeout =
    setTimeout(() => {
      controller.abort();
    }, EMBEDDING_TIMEOUT_MS);

  try {
    const response =
      await fetch(
        getEmbedUrl(),
        {
          method: "POST",

          headers: {
            "Content-Type":
              "application/json",
          },

          body: JSON.stringify({
            model:
              OLLAMA_EMBEDDING_MODEL,

            input:
              cleanedTexts,
          }),

          signal:
            controller.signal,
        }
      );

    const rawText =
      await response.text();

    let data: OllamaEmbedResponse;

    try {
      data =
        JSON.parse(
          rawText
        ) as OllamaEmbedResponse;
    } catch {
      throw new Error(
        `Ollama returned invalid JSON (HTTP ${response.status}).`
      );
    }

    if (!response.ok) {
      throw new Error(
        data.error ||
          `Ollama request failed with HTTP ${response.status}.`
      );
    }

    if (
      !Array.isArray(
        data.embeddings
      )
    ) {
      throw new Error(
        "Ollama response did not contain embeddings."
      );
    }

    if (
      data.embeddings.length !==
      cleanedTexts.length
    ) {
      throw new Error(
        `Expected ${cleanedTexts.length} embeddings, but received ${data.embeddings.length}.`
      );
    }

    for (
      const embedding
      of data.embeddings
    ) {
      if (
        !Array.isArray(
          embedding
        ) ||
        embedding.length === 0
      ) {
        throw new Error(
          "Ollama returned an invalid embedding vector."
        );
      }

      if (
        !embedding.every(
          (value) =>
            Number.isFinite(value)
        )
      ) {
        throw new Error(
          "An embedding vector contains invalid numeric values."
        );
      }
    }

    return data.embeddings;
  } catch (error) {
    if (
      error instanceof Error &&
      error.name ===
        "AbortError"
    ) {
      throw new Error(
        `Ollama embedding request timed out after ${EMBEDDING_TIMEOUT_MS} ms.`
      );
    }

    if (
      error instanceof TypeError &&
      /fetch failed/i.test(
        error.message
      )
    ) {
      throw new Error(
        `Could not connect to Ollama at ${OLLAMA_BASE_URL}. Make sure Ollama is running.`
      );
    }

    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Return the configured embedding model.
 */
export function getEmbeddingModelName(): string {
  return OLLAMA_EMBEDDING_MODEL;
}