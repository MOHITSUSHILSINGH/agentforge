import { Router } from "express";

import {
  getPendingApprovals,
  getApprovalById,
  approveApproval,
  rejectApproval,
} from "../controllers/approvalController";

import { authenticate } from "../middleware/auth.middleware";

const router = Router();

/*
 * =========================================================
 * HUMAN APPROVAL QUEUE
 * =========================================================
 *
 * IMPORTANT:
 * /pending MUST appear before /:id
 * so Express does not interpret "pending"
 * as an approval ID.
 */

/*
 * GET pending approval requests
 */
router.get(
  "/pending",
  authenticate,
  getPendingApprovals
);

/*
 * Get one approval request
 */
router.get(
  "/:id",
  authenticate,
  getApprovalById
);

/*
 * Approve
 */
router.post(
  "/:id/approve",
  authenticate,
  approveApproval
);

/*
 * Reject
 */
router.post(
  "/:id/reject",
  authenticate,
  rejectApproval
);

export default router;