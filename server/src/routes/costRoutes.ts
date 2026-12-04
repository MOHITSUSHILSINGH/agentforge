import { Router } from "express";

import {
  getCostOverview,
  getUsageLimits,
} from "../controllers/costController";
import { authenticate } from "../middleware/auth.middleware";

const router = Router();

router.get("/overview", authenticate, getCostOverview);
router.get("/limits", authenticate, getUsageLimits);

export default router;
