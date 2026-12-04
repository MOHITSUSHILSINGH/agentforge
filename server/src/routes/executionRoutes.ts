import { Router } from "express";

import {
  createExecution,
  listExecutions,
  getExecutionById,
} from "../controllers/executionController";

import { authenticate } from "../middleware/auth.middleware";

const router = Router();

// CREATE EXECUTION
// POST /api/executions
router.post(
  "/",
  authenticate,
  createExecution
);

// GET ALL EXECUTIONS
// GET /api/executions
router.get(
  "/",
  authenticate,
  listExecutions
);

// GET SINGLE EXECUTION
// GET /api/executions/:id
router.get(
  "/:id",
  authenticate,
  getExecutionById
);

export default router;