import express from "express";
import cors from "cors";
import helmet from "helmet";
import { Server } from "socket.io";

import agentRoutes from "./routes/agentRoutes";
import authRoutes from "./routes/auth.routes";
import toolRoutes from "./routes/toolRoutes";
import workflowRoutes from "./routes/workflowRoutes";
import executionRoutes from "./routes/executionRoutes";
import approvalRoutes from "./routes/approvalRoutes";
import auditRoutes from "./routes/auditRoutes";
import knowledgeRoutes from "./routes/KnowledgeRoutes";
import analyticsRoutes from "./routes/analyticsRoutes";
import costRoutes from "./routes/costRoutes";
import evaluationRoutes from "./routes/evaluationRoutes";
import monitoringRoutes from "./routes/monitoringRoutes";

import { errorHandler } from "./middleware/errorHandler";

export function createApp(io: Server) {
  const app = express();

  // Security
  app.use(helmet());

  // CORS
  app.use(
    cors({
      origin:
        process.env.CLIENT_URL ??
        "http://localhost:5173",
    })
  );

  // JSON body parser
  app.use(express.json());

  // Health check
  app.get("/api/health", (_req, res) => {
    res.json({
      success: true,
      service: "agentforge-api",
      status: "healthy",
    });
  });

  // Authentication
  app.use("/api/auth", authRoutes);

  // Agent Management
  app.use("/api/agents", agentRoutes);

  // Tool Management
  app.use("/api/tools", toolRoutes);

  // Agent Executions
  app.use("/api/executions", executionRoutes);

  // Execution analytics
  app.use("/api/analytics", analyticsRoutes);

  // Cost and usage management
  app.use("/api/cost", costRoutes);

  // Production monitoring, alerts and alert history
  app.use("/api/monitoring", monitoringRoutes);

  // On-demand execution evaluations
  app.use("/api/evaluations", evaluationRoutes);

  // Human Approval Queue
  // OWNER / ADMIN authorization is enforced
  // inside approvalRoutes.
  app.use("/api/approvals", approvalRoutes);

  // Workflow Management
  app.use("/api/workflows", workflowRoutes);

  // Knowledge Base Management
  app.use("/api/knowledge-bases", knowledgeRoutes);

  // Audit Logs
  // OWNER / ADMIN authorization is enforced
  // inside auditRoutes.
  app.use("/api/audit-logs", auditRoutes);

  // Socket.IO
  io.on("connection", (socket) => {
    console.log(`Socket connected: ${socket.id}`);

    socket.on("disconnect", () => {
      console.log(`Socket disconnected: ${socket.id}`);
    });
  });

  // Error Handler
  app.use(errorHandler);

  return app;
}