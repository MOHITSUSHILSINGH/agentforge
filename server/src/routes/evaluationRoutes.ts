import { Router } from "express";
import { authenticate } from "../middleware/auth.middleware";
import {
  createEvaluation,
  listEvaluations,
  markEvaluationReviewed,
} from "../controllers/evaluationController";

const router = Router();

router.get("/", authenticate, listEvaluations);
router.post("/", authenticate, createEvaluation);
router.patch("/:id/review", authenticate, markEvaluationReviewed);

export default router;