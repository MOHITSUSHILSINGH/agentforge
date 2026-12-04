import { Router } from "express";

import {
  createAgent,
  deleteAgent,
  getAgent,
  listAgentVersions,
  listAgents,
  restoreAgentVersion,
  updateAgent,
} from "../controllers/agentController";

import { authenticate } from "../middleware/auth.middleware";

const router = Router();

// All agent routes require authentication
router.use(authenticate);

router.get("/", listAgents);

router.post("/", createAgent);

router.get("/:id/versions", listAgentVersions);

router.post("/:id/versions/:versionId/restore", restoreAgentVersion);

router.get("/:id", getAgent);

router.put("/:id", updateAgent);

router.delete("/:id", deleteAgent);

export default router;