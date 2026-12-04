import mongoose from "mongoose";

import Execution from "../models/Execution";
import { env } from "../config/env";

export type UsageLimitStatus = {
  allowed: boolean;
  dailySpend: number;
  dailyBudget?: number;
  dailyTokens: number;
  dailyTokenLimit?: number;
  dailyUsagePercent: number;
  tokenUsagePercent: number;
  message?: string;
};

function startOfUtcDay(date = new Date()) {
  const start = new Date(date);
  start.setUTCHours(0, 0, 0, 0);
  return start;
}

function getUtcDateKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

export async function getUsageLimitStatus(
  userId: string
): Promise<UsageLimitStatus> {
  const userObjectId = new mongoose.Types.ObjectId(userId);
  const today = startOfUtcDay();
  const tomorrow = new Date(today);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);

  const [dailySpendResult, dailyTokenResult] = await Promise.all([
    Execution.aggregate([
      {
        $match: {
          userId: userObjectId,
          status: "COMPLETED",
          createdAt: { $gte: today, $lt: tomorrow },
        },
      },
      {
        $group: {
          _id: null,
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
    ]),
    Execution.aggregate([
      {
        $match: {
          userId: userObjectId,
          status: "COMPLETED",
          createdAt: { $gte: today, $lt: tomorrow },
        },
      },
      {
        $group: {
          _id: null,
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
    ]),
  ]);

  const dailySpend = dailySpendResult[0]?.spend ?? 0;
  const dailyTokens = dailyTokenResult[0]?.tokens ?? 0;
  const dailyBudget = env.COST_DAILY_BUDGET;
  const dailyTokenLimit = env.COST_DAILY_TOKEN_LIMIT;
  const dailyBudgetPercent = dailyBudget
    ? Math.min(100, (dailySpend / dailyBudget) * 100)
    : 0;
  const tokenPercent = dailyTokenLimit
    ? Math.min(100, (dailyTokens / dailyTokenLimit) * 100)
    : 0;
  const budgetExceeded = dailyBudget !== undefined && dailySpend > dailyBudget;
  const tokenLimitExceeded =
    dailyTokenLimit !== undefined && dailyTokens > dailyTokenLimit;

  return {
    allowed: !budgetExceeded && !tokenLimitExceeded,
    dailySpend,
    dailyBudget,
    dailyTokens,
    dailyTokenLimit,
    dailyUsagePercent: dailyBudgetPercent,
    tokenUsagePercent: tokenPercent,
    message: budgetExceeded
      ? "Daily cost budget exceeded."
      : tokenLimitExceeded
        ? "Daily token limit exceeded."
        : undefined,
  };
}

export function getCostTrend(
  rows: Array<{
    date: string;
    spend: number;
    tokens: number;
    executions: number;
  }>,
  days: number
) {
  const byDate = new Map(rows.map((row) => [row.date, row]));
  const trend: Array<{
    date: string;
    spend: number;
    tokens: number;
    executions: number;
  }> = [];

  for (let index = 0; index < days; index += 1) {
    const date = startOfUtcDay();
    date.setUTCDate(date.getUTCDate() - (days - 1 - index));
    const key = getUtcDateKey(date);
    const row = byDate.get(key);
    trend.push({
      date: key,
      spend: row?.spend ?? 0,
      tokens: row?.tokens ?? 0,
      executions: row?.executions ?? 0,
    });
  }

  return trend;
}
