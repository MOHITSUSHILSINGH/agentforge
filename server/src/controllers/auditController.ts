import { Request, Response } from "express";

import AuditLog from "../models/Auditlog";
import User from "../models/User";

type AuthenticatedRequest = Request & {
  userId?: string;
};

function getAuthenticatedUserId(
  req: Request
): string | null {
  const request =
    req as AuthenticatedRequest;

  if (!request.userId) {
    return null;
  }

  return String(request.userId);
}

async function getAuthorizedUser(
  req: Request
) {
  const userId =
    getAuthenticatedUserId(req);

  if (!userId) {
    return null;
  }

  const user =
    await User.findById(userId);

  if (!user) {
    return null;
  }

  if (
    user.role !== "OWNER" &&
    user.role !== "ADMIN"
  ) {
    return null;
  }

  return user;
}

/*
 * =========================================================
 * GET AUDIT LOGS
 * =========================================================
 *
 * GET /api/audit-logs
 *
 * Query parameters:
 *
 * page
 * limit
 * eventType
 * outcome
 * riskLevel
 * agentId
 * toolId
 * executionId
 * search
 */

export async function getAuditLogs(
  req: Request,
  res: Response
) {
  try {
    const user =
      await getAuthorizedUser(req);

    if (!user) {
      return res.status(403).json({
        success: false,
        message:
          "Only OWNER or ADMIN users can access audit logs.",
      });
    }

    const pageRaw = Number(
      req.query.page ?? 1
    );

    const limitRaw = Number(
      req.query.limit ?? 25
    );

    const page =
      Number.isFinite(pageRaw) &&
      pageRaw > 0
        ? Math.floor(pageRaw)
        : 1;

    const limit =
      Number.isFinite(limitRaw) &&
      limitRaw > 0
        ? Math.min(
            Math.floor(limitRaw),
            100
          )
        : 25;

    const eventType =
      typeof req.query.eventType ===
      "string"
        ? req.query.eventType.trim()
        : "";

    const outcome =
      typeof req.query.outcome ===
      "string"
        ? req.query.outcome.trim()
        : "";

    const riskLevel =
      typeof req.query.riskLevel ===
      "string"
        ? req.query.riskLevel.trim()
        : "";

    const agentId =
      typeof req.query.agentId ===
      "string"
        ? req.query.agentId.trim()
        : "";

    const toolId =
      typeof req.query.toolId ===
      "string"
        ? req.query.toolId.trim()
        : "";

    const executionId =
      typeof req.query.executionId ===
      "string"
        ? req.query.executionId.trim()
        : "";

    const search =
      typeof req.query.search ===
      "string"
        ? req.query.search.trim()
        : "";

    const filter: Record<
      string,
      unknown
    > = {};

    if (eventType) {
      filter.eventType =
        eventType;
    }

    if (outcome) {
      filter.outcome =
        outcome;
    }

    if (riskLevel) {
      filter.riskLevel =
        riskLevel;
    }

    if (agentId) {
      filter.agentId =
        agentId;
    }

    if (toolId) {
      filter.toolId =
        toolId;
    }

    if (executionId) {
      filter.executionId =
        executionId;
    }

    if (search) {
      filter.$or = [
        {
          agentName: {
            $regex: search,
            $options: "i",
          },
        },
        {
          toolName: {
            $regex: search,
            $options: "i",
          },
        },
        {
          action: {
            $regex: search,
            $options: "i",
          },
        },
        {
          inputSummary: {
            $regex: search,
            $options: "i",
          },
        },
        {
          decisionReason: {
            $regex: search,
            $options: "i",
          },
        },
      ];
    }

    const skip =
      (page - 1) * limit;

    const [
      logs,
      total,
    ] = await Promise.all([
      AuditLog.find(filter)
        .sort({
          createdAt: -1,
        })
        .skip(skip)
        .limit(limit)
        .populate(
          "agentId",
          "name status riskLevel"
        )
        .populate(
          "toolId",
          "name type status riskLevel"
        )
        .populate(
          "userId",
          "name email role"
        )
        .lean(),

      AuditLog.countDocuments(
        filter
      ),
    ]);

    const totalPages =
      Math.max(
        Math.ceil(
          total / limit
        ),
        1
      );

    return res.status(200).json({
      success: true,
      data: logs,
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasNextPage:
          page < totalPages,
        hasPreviousPage:
          page > 1,
      },
    });
  } catch (error) {
    console.error(
      "Failed to load audit logs:",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        "Failed to load audit logs.",
    });
  }
}

/*
 * =========================================================
 * GET AUDIT LOG BY ID
 * =========================================================
 *
 * GET /api/audit-logs/:id
 */

export async function getAuditLogById(
  req: Request,
  res: Response
) {
  try {
    const user =
      await getAuthorizedUser(req);

    if (!user) {
      return res.status(403).json({
        success: false,
        message:
          "Only OWNER or ADMIN users can access audit logs.",
      });
    }

    const { id } =
      req.params;

    const log =
      await AuditLog.findById(id)
        .populate(
          "agentId",
          "name description model status riskLevel"
        )
        .populate(
          "toolId",
          "name description type endpoint method status riskLevel requiresApproval"
        )
        .populate(
          "userId",
          "name email role"
        )
        .populate(
          "executionId",
          "input output status error createdAt completedAt"
        )
        .lean();

    if (!log) {
      return res.status(404).json({
        success: false,
        message:
          "Audit log not found.",
      });
    }

    return res.status(200).json({
      success: true,
      data: log,
    });
  } catch (error) {
    console.error(
      "Failed to load audit log:",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        "Failed to load audit log.",
    });
  }
}