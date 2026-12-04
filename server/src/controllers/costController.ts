import { Request, Response } from "express";
import mongoose from "mongoose";

import Execution from "../models/Execution";
import { env } from "../config/env";
import {
  getCostTrend,
  getUsageLimitStatus,
} from "../services/costUsage.service";

const ALLOWED_RANGES = [7, 30, 90];

function getUserId(req: Request) {
  return String((req as Request & { userId: string }).userId || "");
}

export async function getCostOverview(req: Request, res: Response) {
  try {
    const userId = getUserId(req);

    if (!mongoose.isValidObjectId(userId)) {
      return res.status(401).json({
        success: false,
        message: "Authentication is required.",
      });
    }

    const days = ALLOWED_RANGES.includes(Number(req.query.days))
      ? Number(req.query.days)
      : 30;
    const userObjectId = new mongoose.Types.ObjectId(userId);
    const start = new Date();
    start.setUTCHours(0, 0, 0, 0);
    start.setUTCDate(start.getUTCDate() - (days - 1));
    const end = new Date(start);
    end.setUTCDate(end.getUTCDate() + days);

    const [summary, trendRows, agentRows, modelRows, versionRows, recentRows, limit] =
      await Promise.all([
        Execution.aggregate([
          {
            $match: {
              userId: userObjectId,
              status: "COMPLETED",
              createdAt: { $gte: start, $lt: end },
            },
          },
          {
            $group: {
              _id: null,
              executions: { $sum: 1 },
              totalCost: { $sum: { $ifNull: ["$estimatedCost", 0] } },
              promptTokens: {
                $sum: { $ifNull: ["$promptTokens", 0] },
              },
              completionTokens: {
                $sum: { $ifNull: ["$completionTokens", 0] },
              },
              averageCost: {
                $avg: { $ifNull: ["$estimatedCost", 0] },
              },
              currency: {
                $first: { $ifNull: ["$pricing.currency", "USD"] },
              },
            },
          },
        ]),
        Execution.aggregate([
          {
            $match: {
              userId: userObjectId,
              status: "COMPLETED",
              createdAt: { $gte: start, $lt: end },
            },
          },
          {
            $group: {
              _id: {
                $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone: "UTC" },
              },
              spend: { $sum: { $ifNull: ["$estimatedCost", 0] } },
              tokens: {
                $sum: {
                  $add: [
                    { $ifNull: ["$promptTokens", 0] },
                    { $ifNull: ["$completionTokens", 0] },
                  ],
                },
              },
              executions: { $sum: 1 },
            },
          },
        ]),
        Execution.aggregate([
          {
            $match: {
              userId: userObjectId,
              status: "COMPLETED",
              createdAt: { $gte: start, $lt: end },
            },
          },
          {
            $group: {
              _id: "$agentId",
              executions: { $sum: 1 },
              spend: { $sum: { $ifNull: ["$estimatedCost", 0] } },
              tokens: {
                $sum: {
                  $add: [
                    { $ifNull: ["$promptTokens", 0] },
                    { $ifNull: ["$completionTokens", 0] },
                  ],
                },
              },
            },
          },
          { $sort: { spend: -1 } },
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
              spend: 1,
              tokens: 1,
            },
          },
        ]),
        Execution.aggregate([
          {
            $match: {
              userId: userObjectId,
              status: "COMPLETED",
              createdAt: { $gte: start, $lt: end },
            },
          },
          {
            $group: {
              _id: { $ifNull: ["$modelName", "Unknown model"] },
              executions: { $sum: 1 },
              spend: { $sum: { $ifNull: ["$estimatedCost", 0] } },
              tokens: {
                $sum: {
                  $add: [
                    { $ifNull: ["$promptTokens", 0] },
                    { $ifNull: ["$completionTokens", 0] },
                  ],
                },
              },
            },
          },
          { $sort: { spend: -1 } },
        ]),
        Execution.aggregate([
          {
            $match: {
              userId: userObjectId,
              status: "COMPLETED",
              createdAt: { $gte: start, $lt: end },
            },
          },
          {
            $group: {
              _id: "$agentVersionId",
              executions: { $sum: 1 },
              spend: { $sum: { $ifNull: ["$estimatedCost", 0] } },
            },
          },
          { $sort: { spend: -1 } },
          { $limit: 8 },
          {
            $lookup: {
              from: "agentversions",
              localField: "_id",
              foreignField: "_id",
              as: "version",
            },
          },
          { $unwind: { path: "$version", preserveNullAndEmptyArrays: true } },
          {
            $project: {
              _id: 0,
              versionId: { $toString: "$_id" },
              versionNumber: { $ifNull: ["$version.versionNumber", 0] },
              name: { $ifNull: ["$version.name", "Unknown version"] },
              executions: 1,
              spend: 1,
            },
          },
        ]),
        Execution.find({
          userId: userObjectId,
          status: "COMPLETED",
          createdAt: { $gte: start, $lt: end },
        })
          .sort({ createdAt: -1 })
          .limit(8)
          .select(
            "agentId modelName estimatedCost promptTokens completionTokens createdAt"
          )
          .populate("agentId", "name")
          .lean(),
        getUsageLimitStatus(userId),
      ]);

    const summaryData = summary[0] ?? {};
    const currency = summaryData.currency ?? env.COST_CURRENCY;
    const trend = getCostTrend(trendRows, days);

    return res.status(200).json({
      success: true,
      data: {
        rangeDays: days,
        currency,
        summary: {
          executions: summaryData.executions ?? 0,
          totalCost: summaryData.totalCost ?? 0,
          promptTokens: summaryData.promptTokens ?? 0,
          completionTokens: summaryData.completionTokens ?? 0,
          totalTokens:
            (summaryData.promptTokens ?? 0) +
            (summaryData.completionTokens ?? 0),
          averageCost: summaryData.averageCost ?? null,
          costReportedRuns: summaryData.executions ?? 0,
        },
        trend,
        agents: agentRows,
        models: modelRows,
        versions: versionRows,
        recentExecutions: recentRows.map((execution: any) => ({
          _id: String(execution._id),
          agentId: String(execution.agentId?._id ?? execution.agentId),
          agentName: execution.agentId?.name ?? "Deleted agent",
          model: execution.modelName ?? "Unknown model",
          estimatedCost: execution.estimatedCost ?? 0,
          promptTokens: execution.promptTokens ?? 0,
          completionTokens: execution.completionTokens ?? 0,
          createdAt: execution.createdAt,
        })),
        limits: limit,
        pricing: {
          source: "MODEL_COSTS_JSON",
          defaultCurrency: env.COST_CURRENCY,
          dailyBudget: env.COST_DAILY_BUDGET,
          dailyTokenLimit: env.COST_DAILY_TOKEN_LIMIT,
          ollamaIsBillable: false,
        },
      },
    });
  } catch (error) {
    console.error("Cost overview error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to load cost and usage data.",
    });
  }
}

export async function getUsageLimits(req: Request, res: Response) {
  try {
    const userId = getUserId(req);
    if (!mongoose.isValidObjectId(userId)) {
      return res.status(401).json({
        success: false,
        message: "Authentication is required.",
      });
    }

    return res.status(200).json({
      success: true,
      data: await getUsageLimitStatus(userId),
    });
  } catch (error) {
    console.error("Usage limits error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to load usage limits.",
    });
  }
}
