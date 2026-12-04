import mongoose, { Document, Schema, Types } from "mongoose";

export type MonitoringAlertSeverity = "INFO" | "WARNING" | "CRITICAL";
export type MonitoringAlertStatus = "OPEN" | "ACKNOWLEDGED" | "RESOLVED";

export interface IMonitoringAlert extends Document {
  userId: Types.ObjectId;
  ruleId: string;
  name: string;
  severity: MonitoringAlertSeverity;
  status: MonitoringAlertStatus;
  metric: string;
  threshold: number;
  actual: number;
  message: string;
  agentId?: Types.ObjectId;
  executionId?: Types.ObjectId;
  acknowledgedAt?: Date;
  acknowledgedBy?: Types.ObjectId;
  resolvedAt?: Date;
  resolvedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const monitoringAlertSchema = new Schema<IMonitoringAlert>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    ruleId: {
      type: String,
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    severity: {
      type: String,
      enum: ["INFO", "WARNING", "CRITICAL"],
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: ["OPEN", "ACKNOWLEDGED", "RESOLVED"],
      default: "OPEN",
      index: true,
    },
    metric: { type: String, required: true },
    threshold: { type: Number, required: true },
    actual: { type: Number, required: true },
    message: { type: String, required: true, maxlength: 2000 },
    agentId: { type: Schema.Types.ObjectId, ref: "Agent", index: true },
    executionId: { type: Schema.Types.ObjectId, ref: "Execution", index: true },
    acknowledgedAt: { type: Date },
    acknowledgedBy: { type: Schema.Types.ObjectId, ref: "User" },
    resolvedAt: { type: Date },
    resolvedBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

monitoringAlertSchema.index({ userId: 1, status: 1, createdAt: -1 });

const MonitoringAlert =
  mongoose.models.MonitoringAlert ||
  mongoose.model<IMonitoringAlert>("MonitoringAlert", monitoringAlertSchema);

export default MonitoringAlert;
