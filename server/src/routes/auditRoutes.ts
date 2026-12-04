import { Router } from "express";

import {
  getAuditLogs,
  getAuditLogById,
} from "../controllers/auditController";

import {
  authenticate,
} from "../middleware/auth.middleware";

const router = Router();

router.get(
  "/",
  authenticate,
  getAuditLogs
);

router.get(
  "/:id",
  authenticate,
  getAuditLogById
);

export default router;