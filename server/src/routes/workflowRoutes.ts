import { Router } from "express";
import {
  listWorkflows,
  getWorkflow,
  createWorkflow,
  updateWorkflow,
  deleteWorkflow,
  runWorkflow,
  getWorkflowRuns,
  getWorkflowRun,
} from "../controllers/workflowController";
import { authenticate } from "../middleware/auth.middleware";

const router = Router();

router.get("/", authenticate, listWorkflows);

// These routes must appear before /:id so "runs" is not treated as a workflow id.
router.get("/:id/runs", authenticate, getWorkflowRuns);
router.post("/:id/run", authenticate, runWorkflow);
router.get("/runs/:runId", authenticate, getWorkflowRun);

router.get("/:id", authenticate, getWorkflow);
router.post("/", authenticate, createWorkflow);
router.put("/:id", authenticate, updateWorkflow);
router.delete("/:id", authenticate, deleteWorkflow);

export default router;
