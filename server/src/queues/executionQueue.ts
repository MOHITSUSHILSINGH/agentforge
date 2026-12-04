import { Queue } from "bullmq";
import { env } from "../config/env";

export const executionQueue =
  new Queue("agent-executions", {
    connection: {
      url: env.REDIS_URL,
    },
  });