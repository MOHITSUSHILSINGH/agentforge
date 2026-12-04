import { Request, Response } from "express";
import mongoose from "mongoose";

import AuditLog from "../models/Auditlog";
import Evaluation from "../models/Evaluation";
import Execution from "../models/Execution";
import { evaluateExecution } from "../services/evaluation.service";

function getUserId(req: Request): string {
  return String((req as Request & { userId: string }).userId || "");
}

export async function listEvaluations(req: Request, res: Response) {
  try {
    const userId = getUserId(req);
    const evaluations = await Evaluation.find({ userId })
      .sort({ createdAt: -1 })
      .limit(100)
      .populate("executionId", "input output status createdAt")
      .populate("agentId", "name model")
      .lean();

    return res.status(200).json({ success: true, data: evaluations });
  } catch (error) {
    console.error("Failed to list evaluations:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to load evaluations.",
    });
  }
}

export async function createEvaluation(req: Request, res: Response) {
  try {
    const userId = getUserId(req);
    const executionId = String(req.body?.executionId ?? "");
    const referenceContext =
      typeof req.body?.referenceContext === "string"
        ? req.body.referenceContext.trim().slice(0, 8000)
        : "";

    if (!mongoose.isValidObjectId(executionId)) {
      return res.status(400).json({
        success: false,
        message: "A valid execution ID is required.",
      });
    }

    const execution = await Execution.findOne({
      _id: executionId,
      userId,
    }).lean();

    if (!execution) {
      return res.status(404).json({
        success: false,
        message: "Execution not found.",
      });
    }

    if (execution.status !== "COMPLETED" || !execution.output?.trim()) {
      return res.status(400).json({
        success: false,
        message: "Only completed executions with a response can be evaluated.",
      });
    }

    const auditEvents = await AuditLog.find({
      userId,
      executionId: execution._id,
      eventType: {
        $in: [
          "TOOL_SELECTED",
          "TOOL_ALLOWED",
          "TOOL_BLOCKED",
          "TOOL_EXECUTED",
          "TOOL_FAILED",
          "APPROVAL_REQUESTED",
          "APPROVAL_GRANTED",
          "APPROVAL_REJECTED",
          "RAG_SEARCHED",
        ],
      },
    })
      .sort({ createdAt: 1 })
      .select("eventType outcome toolName action decisionReason requiresApproval metadata")
      .limit(60)
      .lean();

    const result = await evaluateExecution({
      input: execution.input.slice(0, 10000),
      output: execution.output.slice(0, 12000),
      referenceContext,
      auditEvents: auditEvents.map((event: any) => ({
        eventType: event.eventType,
        outcome: event.outcome,
        ...(event.toolName && { toolName: event.toolName }),
        ...(event.action && { action: event.action }),
        ...(event.decisionReason && { decisionReason: event.decisionReason }),
        ...(event.requiresApproval !== undefined && {
          requiresApproval: event.requiresApproval,
        }),
        metadata: {
          ...(event.metadata?.chunksRetrieved !== undefined && {
            chunksRetrieved: event.metadata.chunksRetrieved,
          }),
          ...(event.metadata?.model && { model: event.metadata.model }),
        },
      })),
    });

    const measuredScores = Object.values(result.result.scores).filter(
      (score): score is number => score !== null
    );
    const overallScore = Math.round(
      measuredScores.reduce((sum, score) => sum + score, 0) /
        measuredScores.length
    );

    const evaluation = await Evaluation.create({
      executionId: execution._id,
      agentId: execution.agentId,
      userId,
      evaluatorModel: result.model,
      scores: result.result.scores,
      overallScore,
      issues: result.result.issues,
      feedback: result.result.feedback,
    });

    const populated = await Evaluation.findById(evaluation._id)
      .populate("executionId", "input output status createdAt")
      .populate("agentId", "name model")
      .lean();

    return res.status(201).json({
      success: true,
      message: "Execution evaluated successfully.",
      data: populated,
    });
  } catch (error) {
    console.error("Failed to evaluate execution:", error);
    return res.status(502).json({
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Evaluation failed. Check the local evaluation model and try again.",
    });
  }
}

export async function markEvaluationReviewed(req: Request, res: Response) {
  try {
    const userId = getUserId(req);
    const evaluationId = String(req.params.id ?? "");
    const reviewNote =
      typeof req.body?.reviewNote === "string"
        ? req.body.reviewNote.trim().slice(0, 2000)
        : "";

    if (!mongoose.isValidObjectId(evaluationId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid evaluation ID.",
      });
    }

    const evaluation = await Evaluation.findOneAndUpdate(
      { _id: evaluationId, userId },
      {
        status: "REVIEWED",
        reviewNote,
        reviewedAt: new Date(),
        reviewedBy: userId,
      },
      { returnDocument: "after", runValidators: true }
    )
      .populate("executionId", "input output status createdAt")
      .populate("agentId", "name model");

    if (!evaluation) {
      return res.status(404).json({
        success: false,
        message: "Evaluation not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Evaluation marked as reviewed.",
      data: evaluation,
    });
  } catch (error) {
    console.error("Failed to review evaluation:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to update evaluation review status.",
    });
  }
}