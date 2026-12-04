import { Router } from "express";

import {
  createTool,
  listTools,
  getTool,
  updateTool,
  deleteTool,
} from "../controllers/toolController";

import { authenticate } from "../middleware/auth.middleware";

const router = Router();

// All tool routes require authentication
router.use(authenticate);

router.get("/", listTools);

router.post("/", createTool);

router.get("/:id", getTool);

router.put("/:id", updateTool);

router.delete("/:id", deleteTool);

export default router;