import { Request, Response } from "express";
import mongoose from "mongoose";

import ApprovalRequest from "../models/ApprovalRequest";
import AuditLog from "../models/Auditlog";
import Execution from "../models/Execution";

const ALLOWED_RANGES = [7, 30, 90];

function getUserId(req: Request): string {
  return String((req as Request & { userId: string }).userId || "");
}

export async function getAnalyticsOverview(
  req: Request,
  res: Response
) {
  try {
    const userId = getUserId(req);

    if (!mongoose.isValidObjectId(userId)) {
      return res.status(401).json({
        success: false,
        message: "Authentication is required.",
      });
    }

    const requestedDays = Number(req.query.days);
    const days = ALLOWED_RANGES.includes(requestedDays)
      ? requestedDays
      : 30;
    const userObjectId = new mongoose.Types.ObjectId(userId);
    const start = new Date();
    start.setUTCHours(0, 0, 0, 0);
    start.setUTCDate(start.getUTCDate() - (days - 1));

    const executionMatch = {
      userId: userObjectId,
      createdAt: { $gte: start },
    };
    const auditMatch = {
      userId: userObjectId,
      createdAt: { $gte: start },
    };

    const [
      [summary = {}],
      trendRows,
      agentRows,
      toolRows,
      [ragSummary = {}],
      modelRows,
      [approvalSummary = {}],
      recentRows,
    ] = await Promise.all([
      Execution.aggregate([
        { $match: executionMatch },
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            completed: {
              $sum: { $cond: [{ $eq: ["$status", "COMPLETED"] }, 1, 0] },
            },
            failed: {
              $sum: { $cond: [{ $eq: ["$status", "FAILED"] }, 1, 0] },
            },
            blocked: {
              $sum: { $cond: [{ $eq: ["$status", "BLOCKED"] }, 1, 0] },
            },
            waitingApproval: {
              $sum: {
                $cond: [{ $eq: ["$status", "WAITING_APPROVAL"] }, 1, 0],
              },
            },
            inProgress: {
              $sum: {
                $cond: [
                  { $in: ["$status", ["QUEUED", "RUNNING"]] },
                  1,
                  0,
                ],
              },
            },
            averageDurationMs: {
              $avg: {
                $cond: [
                  {
                    $and: [
                      { $eq: ["$status", "COMPLETED"] },
                      { $ne: [{ $ifNull: ["$startedAt", null] }, null] },
                      { $ne: [{ $ifNull: ["$completedAt", null] }, null] },
                    ],
                  },
                  { $subtract: ["$completedAt", "$startedAt"] },
                  null,
                ],
              },
            },
          },
        },
        { $project: { _id: 0 } },
      ]),
      Execution.aggregate([
        { $match: executionMatch },
        {
          $group: {
            _id: {
              $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone: "UTC" },
            },
            total: { $sum: 1 },
            completed: {
              $sum: { $cond: [{ $eq: ["$status", "COMPLETED"] }, 1, 0] },
            },
            failed: {
              $sum: {
                $cond: [
                  { $in: ["$status", ["FAILED", "BLOCKED"]] },
                  1,
                  0,
                ],
              },
            },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      Execution.aggregate([
        { $match: executionMatch },
        {
          $group: {
            _id: "$agentId",
            executions: { $sum: 1 },
            completed: {
              $sum: { $cond: [{ $eq: ["$status", "COMPLETED"] }, 1, 0] },
            },
            failed: {
              $sum: {
                $cond: [
                  { $in: ["$status", ["FAILED", "BLOCKED"]] },
                  1,
                  0,
                ],
              },
            },
          },
        },
        { $sort: { executions: -1 } },
        { $limit: 8 },
        {
          $lookup: {
            from: "agents",
            localField: "_id",
            foreignField: "_id",
            as: "agent",
          },
        },
        { $unwind: { path: "$agent", preserveNullAndEmptyArrays: true } },
        {
          $project: {
            _id: 0,
            agentId: { $toString: "$_id" },
            name: { $ifNull: ["$agent.name", "Deleted agent"] },
            executions: 1,
            completed: 1,
            failed: 1,
          },
        },
      ]),
      AuditLog.aggregate([
        {
          $match: {
            ...auditMatch,
            eventType: { $in: ["TOOL_EXECUTED", "TOOL_FAILED"] },
          },
        },
        {
          $group: {
            _id: { $ifNull: ["$toolName", "Unknown tool"] },
            executions: { $sum: { $cond: [{ $eq: ["$eventType", "TOOL_EXECUTED"] }, 1, 0] } },
            failures: { $sum: { $cond: [{ $eq: ["$eventType", "TOOL_FAILED"] }, 1, 0] } },
          },
        },
        { $sort: { executions: -1, failures: -1 } },
        { $limit: 8 },
        { $project: { _id: 0, name: "$_id", executions: 1, failures: 1 } },
      ]),
      AuditLog.aggregate([
        { $match: { ...auditMatch, eventType: "RAG_SEARCHED" } },
        {
          $group: {
            _id: null,
            searches: { $sum: 1 },
            chunksRetrieved: { $sum: { $ifNull: ["$metadata.chunksRetrieved", 0] } },
          },
        },
        { $project: { _id: 0 } },
      ]),
      AuditLog.aggregate([
        {
          $match: {
            ...auditMatch,
            eventType: "EXECUTION_COMPLETED",
            outcome: "SUCCESS",
          },
        },
        {
          $group: {
            _id: { $ifNull: ["$metadata.model", "Unknown model"] },
            executions: { $sum: 1 },
            promptTokens: { $sum: { $ifNull: ["$metadata.promptTokens", 0] } },
            completionTokens: { $sum: { $ifNull: ["$metadata.completionTokens", 0] } },
            tokenReportedRuns: {
              $sum: {
                $cond: [
                  { $or: [
                    { $ne: [{ $ifNull: ["$metadata.promptTokens", null] }, null] },
                    { $ne: [{ $ifNull: ["$metadata.completionTokens", null] }, null] },
                  ] },
                  1,
                  0,
                ],
              },
            },
          },
        },
        { $sort: { executions: -1 } },
        { $project: { _id: 0, model: "$_id", executions: 1, promptTokens: 1, completionTokens: 1, tokenReportedRuns: 1 } },
      ]),
      ApprovalRequest.aggregate([
        {
          $match: {
            requestedBy: userObjectId,
            createdAt: { $gte: start },
          },
        },
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            pending: { $sum: { $cond: [{ $eq: ["$status", "PENDING"] }, 1, 0] } },
            approved: { $sum: { $cond: [{ $eq: ["$status", "APPROVED"] }, 1, 0] } },
            rejected: { $sum: { $cond: [{ $eq: ["$status", "REJECTED"] }, 1, 0] } },
          },
        },
        { $project: { _id: 0 } },
      ]),
      Execution.find(executionMatch)
        .sort({ createdAt: -1 })
        .limit(8)
        .select("agentId status createdAt startedAt completedAt")
        .populate("agentId", "name")
        .lean(),
    ]);

    const trendByDate = new Map(
      trendRows.map((row: any) => [row._id, row])
    );
    const trend = Array.from({ length: days }, (_, index) => {
      const date = new Date(start);
      date.setUTCDate(start.getUTCDate() + index);
      const key = date.toISOString().slice(0, 10);
      const row = trendByDate.get(key) as any;
      return {
        date: key,
        total: row?.total ?? 0,
        completed: row?.completed ?? 0,
        failed: row?.failed ?? 0,
      };
    });

    const completedOrFailed =
      (summary.completed ?? 0) + (summary.failed ?? 0);
    const modelUsage = modelRows.map((row: any) => ({
      ...row,
      reportedTokens: row.promptTokens + row.completionTokens,
    }));

    return res.status(200).json({
      success: true,
      data: {
        rangeDays: days,
        summary: {
          total: summary.total ?? 0,
          completed: summary.completed ?? 0,
          failed: summary.failed ?? 0,
          blocked: summary.blocked ?? 0,
          waitingApproval: summary.waitingApproval ?? 0,
          inProgress: summary.inProgress ?? 0,
          averageDurationMs: summary.averageDurationMs ?? null,
          successRate: completedOrFailed
            ? Math.round(((summary.completed ?? 0) / completedOrFailed) * 100)
            : null,
        },
        trend,
        agents: agentRows.map((row: any) => ({
          ...row,
          successRate: row.completed + row.failed
            ? Math.round((row.completed / (row.completed + row.failed)) * 100)
            : null,
        })),
        tools: toolRows,
        governance: {
          approvals: approvalSummary.total ?? 0,
          pendingApprovals: approvalSummary.pending ?? 0,
          approved: approvalSummary.approved ?? 0,
          rejected: approvalSummary.rejected ?? 0,
          ragSearches: ragSummary.searches ?? 0,
          chunksRetrieved: ragSummary.chunksRetrieved ?? 0,
        },
        modelUsage,
        recentExecutions: recentRows.map((execution: any) => ({
          _id: String(execution._id),
          status: execution.status,
          createdAt: execution.createdAt,
          durationMs:
            execution.startedAt && execution.completedAt
              ? new Date(execution.completedAt).getTime() - new Date(execution.startedAt).getTime()
              : null,
          agentName:
            execution.agentId && typeof execution.agentId === "object"
              ? execution.agentId.name ?? "Deleted agent"
              : "Deleted agent",
        })),
      },
    });
  } catch (error) {
    console.error("Execution analytics error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to load execution analytics.",
    });
  }
}