import { Router } from "express";
import { authenticate } from "../middleware/auth.middleware";
import { getAnalyticsOverview } from "../controllers/analyticsController";

const router = Router();

router.get("/overview", authenticate, getAnalyticsOverview);

export default router;