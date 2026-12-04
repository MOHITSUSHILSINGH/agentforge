import { Router } from "express";
import {
  getMonitoringOverview,
  updateAlert,
} from "../controllers/monitoringController";
import { authenticate } from "../middleware/auth.middleware";

const router = Router();

router.use(authenticate);
router.get("/overview", getMonitoringOverview);
router.patch("/alerts/:alertId", updateAlert);

export default router;
