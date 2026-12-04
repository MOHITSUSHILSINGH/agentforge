import { Request, Response } from "express";
import mongoose from "mongoose";
import MonitoringAlert from "../models/MonitoringAlert";
import {
  createMonitoringAlert,
  DEFAULT_MONITORING_RULES,
  evaluateMonitoringRules,
  getMonitoringMetrics,
  updateMonitoringAlertStatus,
} from "../services/monitoring.service";

function getUserId(req: Request): string {
  return String((req as Request & { userId?: string }).userId ?? "");
}

export async function getMonitoringOverview(req: Request, res: Response) {
  try {
    const userId = getUserId(req);
    const days = Number(req.query.days ?? 30);
    const rangeDays = [7, 30, 90].includes(days) ? days : 30;
    const metrics = await getMonitoringMetrics(userId, rangeDays);
    const alerts = await evaluateMonitoringRules(userId, metrics);

    const persistedAlerts = await MonitoringAlert.find({ userId: new mongoose.Types.ObjectId(userId) })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    const activeAlertKeys = new Set(
      persistedAlerts
        .filter((alert: any) => ["OPEN", "ACKNOWLEDGED"].includes(alert.status))
        .map((alert: any) => `${alert.ruleId}:${alert.metric}`)
    );

    const newAlerts = alerts.filter((alert) => !activeAlertKeys.has(`${alert.rule.id}:${alert.rule.metric}`));
    const createdAlerts = await Promise.all(
      newAlerts.map((alert) => createMonitoringAlert(userId, alert))
    );
    const allAlerts = [...createdAlerts, ...persistedAlerts];

    return res.status(200).json({
      success: true,
      data: {
        metrics,
        rules: DEFAULT_MONITORING_RULES,
        alerts: allAlerts,
        generatedAt: new Date().toISOString(),
      },
    });
  } catch (error) {
    console.error("Failed to load monitoring overview:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to load monitoring data.",
    });
  }
}

export async function updateAlert(req: Request, res: Response) {
  try {
    const userId = getUserId(req);
    const alertId = String(req.params.alertId ?? "");
    const status = String(req.body?.status ?? "");
    const allowedStatuses = ["OPEN", "ACKNOWLEDGED", "RESOLVED"];

    if (!mongoose.isValidObjectId(alertId) || !allowedStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid alert status.",
      });
    }

    const alert = await updateMonitoringAlertStatus(userId, alertId, status as any, getUserId(req));
    if (!alert) {
      return res.status(404).json({ success: false, message: "Alert not found." });
    }

    return res.status(200).json({ success: true, data: alert });
  } catch (error) {
    console.error("Failed to update monitoring alert:", error);
    return res.status(500).json({ success: false, message: "Failed to update alert." });
  }
}
