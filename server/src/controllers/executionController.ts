import { Request, Response } from "express";
import { Agent } from "../models/Agent";
import Execution from "../models/Execution";
import { executionQueue } from "../queues/executionQueue";
import { pinCurrentAgentVersion } from "../services/agentVersion.service";
import { getUsageLimitStatus } from "../services/costUsage.service";
import { getModelPricing } from "../services/modelPricing.service";

// CREATE EXECUTION
export async function createExecution(req: Request, res: Response) {
  try {
    const userId = (req as Request & { userId: string }).userId;

    const { agentId, input } = req.body;

    if (!agentId || !input) {
      return res.status(400).json({
        success: false,
        message: "agentId and input are required",
      });
    }

    const agent = await Agent.findById(agentId);

    if (!agent) {
      return res.status(404).json({
        success: false,
        message: "Agent not found",
      });
    }

    const limitStatus = await getUsageLimitStatus(userId);

    if (!limitStatus.allowed) {
      return res.status(429).json({
        success: false,
        message: limitStatus.message,
        data: limitStatus,
      });
    }

    const agentVersion = await pinCurrentAgentVersion(agent, userId);

    const execution = await Execution.create({
      agentId: agent._id,
      ...(agentVersion && { agentVersionId: agentVersion._id }),
      userId,
      input,
      status: "QUEUED",
      pricing: getModelPricing(agentVersion?.model ?? agent.model),
    });

    await executionQueue.add("execute-agent", {
      executionId: execution._id.toString(),
      agentId: agent._id.toString(),
      ...(agentVersion && { agentVersionId: agentVersion._id.toString() }),
      userId,
      input,
    });

    return res.status(201).json({
      success: true,
      message: "Execution queued successfully",
      data: execution,
    });
  } catch (error) {
    console.error("Create execution error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to create execution",
    });
  }
}

// GET ALL EXECUTIONS
export async function listExecutions(req: Request, res: Response) {
  try {
    const userId = (req as Request & { userId: string }).userId;

    const executions = await Execution.find({ userId })
      .populate("agentId", "name model status riskLevel")
      .populate("agentVersionId", "versionNumber model changeNotes")
      .sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      data: executions,
    });
  } catch (error) {
    console.error("List executions error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch executions",
    });
  }
}

// GET SINGLE EXECUTION
export async function getExecutionById(req: Request, res: Response) {
  try {
    const userId = (req as Request & { userId: string }).userId;
    const { id } = req.params;

    if (!id) {
      return res.status(400).json({
        success: false,
        message: "Execution ID is required",
      });
    }

    const execution = await Execution.findOne({
      _id: id,
      userId,
    }).populate(
      "agentId",
      "name model status riskLevel instructions"
    ).populate(
      "agentVersionId",
      "versionNumber model changeNotes createdAt"
    );

    if (!execution) {
      return res.status(404).json({
        success: false,
        message: "Execution not found",
      });
    }

    return res.status(200).json({
      success: true,
      data: execution,
    });
  } catch (error) {
    console.error("Get execution error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch execution",
    });
  }
}