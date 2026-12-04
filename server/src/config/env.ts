import "dotenv/config";
import { z } from "zod";

const schema = z.object({
  PORT: z.coerce.number().default(5000),
  CLIENT_URL: z.string().default("http://localhost:5173"),
  MONGODB_URI: z.string().min(1),
  JWT_SECRET: z.string().min(16),
  JWT_EXPIRES_IN: z.string().default("7d"),
  REDIS_URL: z.string().default("redis://localhost:6379"),
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_MODEL: z.string().default("gpt-4o-mini"),
  OLLAMA_BASE_URL: z.string().url().default("http://127.0.0.1:11434"),
  OLLAMA_EVALUATION_MODEL: z.string().default("qwen3:1.7b"),
  OLLAMA_EVALUATION_TIMEOUT_MS: z.coerce.number().int().positive().default(180_000),
  MODEL_COSTS_JSON: z.string().optional(),
  COST_CURRENCY: z.string().default("USD"),
  COST_DAILY_BUDGET: z.coerce.number().nonnegative().optional(),
  COST_DAILY_TOKEN_LIMIT: z.coerce.number().int().nonnegative().optional(),
});

export const env = schema.parse(process.env);
