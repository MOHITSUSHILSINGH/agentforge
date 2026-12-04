import { Request, Response } from "express";
import { Queue } from "bullmq";

import ApprovalRequest from "../models/ApprovalRequest";
import Execution from "../models/Execution";
import { Agent } from "../models/Agent";
import Tool from "../models/Tool";
import User from "../models/User";
import AuditLog from "../models/Auditlog";
import WorkflowRun from "../models/WorkflowRun";

/*
 * =========================================================
 * BULLMQ
 * =========================================================
 */

const REDIS_URL =
  process.env.REDIS_URL ||
  "redis://localhost:6379";

const executionQueue = new Queue(
  "agent-executions",
  {
    connection: {
      url: REDIS_URL,
    },
  }
);

/*
 * =========================================================
 * AUTH HELPERS
 * =========================================================
 */

function getAuthenticatedUserId(
  req: Request
): string | null {
  const directUserId = (req as Request & {
    userId?: string;
  }).userId;

  if (directUserId) {
    return String(directUserId);
  }

  const authUser = (req as any).user;

  if (!authUser) {
    return null;
  }

  const value =
    authUser.userId ??
    authUser.id ??
    authUser._id;

  if (!value) {
    return null;
  }

  return String(value);
}

async function getApprover(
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

  /*
   * Only OWNER and ADMIN can process
   * human approval requests.
   */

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
 * GET PENDING APPROVALS
 * =========================================================
 *
 * GET /api/approvals/pending
 */

export async function getPendingApprovals(
  req: Request,
  res: Response
) {
  try {
    const approver =
      await getApprover(req);

    if (!approver) {
      return res.status(403).json({
        success: false,
        message:
          "Only OWNER or ADMIN users can access the approval queue.",
      });
    }

    const approvals =
      await ApprovalRequest.find({
        status: "PENDING",
      })
        .sort({
          createdAt: -1,
        })
        .populate(
          "executionId",
          "input output status createdAt"
        )
        .populate(
          "agentId",
          "name model status riskLevel"
        )
        .populate(
          "toolId",
          "name description type status riskLevel requiresApproval"
        )
        .populate(
          "requestedBy",
          "name email role"
        );

    return res.status(200).json({
      success: true,
      data: approvals,
    });
  } catch (error) {
    console.error(
      "Failed to load pending approvals:",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        "Failed to load pending approvals.",
    });
  }
}

/*
 * =========================================================
 * GET APPROVAL BY ID
 * =========================================================
 *
 * GET /api/approvals/:id
 */

export async function getApprovalById(
  req: Request,
  res: Response
) {
  try {
    const approver =
      await getApprover(req);

    if (!approver) {
      return res.status(403).json({
        success: false,
        message:
          "Only OWNER or ADMIN users can access approval requests.",
      });
    }

    const { id } = req.params;

    const approval =
      await ApprovalRequest.findById(id)
        .populate(
          "executionId",
          "input output status error createdAt startedAt completedAt"
        )
        .populate(
          "agentId",
          "name model status riskLevel instructions"
        )
        .populate(
          "toolId",
          "name description type endpoint method status requiresApproval riskLevel"
        )
        .populate(
          "requestedBy",
          "name email role"
        )
        .populate(
          "reviewedBy",
          "name email role"
        );

    if (!approval) {
      return res.status(404).json({
        success: false,
        message:
          "Approval request not found.",
      });
    }

    return res.status(200).json({
      success: true,
      data: approval,
    });
  } catch (error) {
    console.error(
      "Failed to load approval request:",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        "Failed to load approval request.",
    });
  }
}

/*
 * =========================================================
 * APPROVE REQUEST
 * =========================================================
 *
 * POST /api/approvals/:id/approve
 */

export async function approveApproval(
  req: Request,
  res: Response
) {
  try {
    const approver =
      await getApprover(req);

    if (!approver) {
      return res.status(403).json({
        success: false,
        message:
          "Only OWNER or ADMIN users can approve requests.",
      });
    }

    const { id } = req.params;

    const reviewComment =
      typeof req.body?.comment === "string"
        ? req.body.comment.trim()
        : "";

    /*
     * Atomic state transition.
     *
     * This prevents two admins from approving
     * the same request simultaneously.
     */

    const approval =
      await ApprovalRequest.findOneAndUpdate(
        {
          _id: id,
          status: "PENDING",
        },
        {
          $set: {
            status: "APPROVED",
            reviewedBy: approver._id,
            reviewedAt: new Date(),
            reviewComment,
          },
        },
        {
          new: true,
        }
      );

    if (!approval) {
      return res.status(409).json({
        success: false,
        message:
          "This approval request is no longer pending.",
      });
    }

    const execution =
      await Execution.findById(
        approval.executionId
      );

    if (!execution) {
      /*
       * Keep the approval state consistent.
       */

      await ApprovalRequest.findByIdAndUpdate(
        approval._id,
        {
          $set: {
            status: "CANCELLED",
            reviewComment:
              "Execution no longer exists.",
          },
        }
      );

      return res.status(404).json({
        success: false,
        message:
          "The execution associated with this approval no longer exists.",
      });
    }

    /*
     * Make sure this approval is actually tied
     * to an execution waiting for human approval.
     */

    if (
      execution.status !==
      "WAITING_APPROVAL"
    ) {
      return res.status(409).json({
        success: false,
        message:
          `Execution is currently ${execution.status} and cannot be approved.`,
      });
    }

    /*
     * Put the execution back into the
     * BullMQ pipeline.
     */

    execution.status = "QUEUED";
    execution.error = "";

    await execution.save();

    /*
     * Queue the same execution again.
     *
     * approvalId tells the worker that this
     * execution has an approved human decision.
     */

    await executionQueue.add(
      "execute-agent",
      {
        executionId:
          approval.executionId.toString(),

        agentId:
          approval.agentId.toString(),

        userId:
          execution.userId.toString(),

        input: execution.input,

        approvalId:
          approval._id.toString(),
      }
    );

    /*
     * =====================================================
     * AUDIT LOG
     * =====================================================
     */

    await AuditLog.create({
      eventType: "APPROVAL_GRANTED",
      outcome: "SUCCESS",

      executionId:
        approval.executionId,

      agentId:
        approval.agentId,

      userId:
        execution.userId,

      toolId:
        approval.toolId,

      agentName:
        approval.agentName,

      toolName:
        approval.toolName,

      action:
        "APPROVAL_GRANTED",

      riskLevel:
        approval.riskLevel,

      requiresApproval: true,

      inputSummary:
        approval.inputSummary,

      decisionReason:
        reviewComment ||
        "Human approval granted.",

      metadata: {
        approvedBy:
          approver._id.toString(),

        approverRole:
          approver.role,
      },
    });

    /*
     * A workflow step is represented by a normal Execution document.
     * Locate the parent WorkflowRun so the frontend can return to the
     * workflow execution trace after approval. Standalone executions
     * simply produce null here and keep their existing redirect.
     */
    const workflowRun =
      await WorkflowRun.findOne({
        userId: execution.userId,
        "stepRuns.executionId": approval.executionId,
      })
        .select("_id")
        .lean();

    const workflowRunId =
      workflowRun && !Array.isArray(workflowRun)
        ? String(workflowRun._id)
        : null;

    const approvalResponse =
      approval.toObject();

    return res.status(200).json({
      success: true,
      message:
        "Approval granted. Execution has been queued for processing.",
      data: {
        ...approvalResponse,
        workflowRunId,
      },
    });
  } catch (error) {
    console.error(
      "Failed to approve request:",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        "Failed to approve request.",
    });
  }
}

/*
 * =========================================================
 * REJECT REQUEST
 * =========================================================
 *
 * POST /api/approvals/:id/reject
 */

export async function rejectApproval(
  req: Request,
  res: Response
) {
  try {
    const approver =
      await getApprover(req);

    if (!approver) {
      return res.status(403).json({
        success: false,
        message:
          "Only OWNER or ADMIN users can reject requests.",
      });
    }

    const { id } = req.params;

    const reviewComment =
      typeof req.body?.comment === "string"
        ? req.body.comment.trim()
        : "";

    const approval =
      await ApprovalRequest.findOneAndUpdate(
        {
          _id: id,
          status: "PENDING",
        },
        {
          $set: {
            status: "REJECTED",
            reviewedBy: approver._id,
            reviewedAt: new Date(),
            reviewComment,
          },
        },
        {
          new: true,
        }
      );

    if (!approval) {
      return res.status(409).json({
        success: false,
        message:
          "This approval request is no longer pending.",
      });
    }

    const execution =
      await Execution.findById(
        approval.executionId
      );

    if (!execution) {
      return res.status(404).json({
        success: false,
        message:
          "The execution associated with this approval no longer exists.",
      });
    }

    /*
     * Rejected executions do not return
     * to BullMQ.
     */

    execution.status = "COMPLETED";

    execution.output =
      reviewComment
        ? `This action was rejected by an administrator. Reason: ${reviewComment}`
        : "This action was rejected by an administrator.";

    execution.error = "";

    execution.completedAt =
      new Date();

    await execution.save();

    /*
     * =====================================================
     * AUDIT LOG
     * =====================================================
     */

    await AuditLog.create({
      eventType: "APPROVAL_REJECTED",
      outcome: "BLOCKED",

      executionId:
        approval.executionId,

      agentId:
        approval.agentId,

      userId:
        execution.userId,

      toolId:
        approval.toolId,

      agentName:
        approval.agentName,

      toolName:
        approval.toolName,

      action:
        "APPROVAL_REJECTED",

      riskLevel:
        approval.riskLevel,

      requiresApproval: true,

      inputSummary:
        approval.inputSummary,

      decisionReason:
        reviewComment ||
        "Human approval rejected.",

      metadata: {
        rejectedBy:
          approver._id.toString(),

        approverRole:
          approver.role,
      },
    });

    const workflowRun =
      await WorkflowRun.findOne({
        userId: execution.userId,
        "stepRuns.executionId": approval.executionId,
      })
        .select("_id")
        .lean();

    const workflowRunId =
      workflowRun && !Array.isArray(workflowRun)
        ? String(workflowRun._id)
        : null;

    const approvalResponse =
      approval.toObject();

    return res.status(200).json({
      success: true,
      message:
        "Approval rejected. The execution has been stopped.",
      data: {
        ...approvalResponse,
        workflowRunId,
      },
    });
  } catch (error) {
    console.error(
      "Failed to reject request:",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        "Failed to reject request.",
    });
  }
}