import { Request, Response } from "express";
import mongoose from "mongoose";
import { Queue } from "bullmq";
import Workflow from "../models/Workflow";
import WorkflowRun from "../models/WorkflowRun";
import Execution from "../models/Execution";
import { Agent } from "../models/Agent";
import Tool from "../models/Tool";
import AuditLog from "../models/Auditlog";
import { pinCurrentAgentVersion } from "../services/agentVersion.service";
import { getModelPricing } from "../services/modelPricing.service";

const getUserId = (req: Request) => (req as Request & { userId?: string }).userId;

const isOwnerAdmin = (req: Request) => {
  const role = (req as Request & { userRole?: string }).userRole;
  return role === "OWNER" || role === "ADMIN";
};

const normalizeSteps = (steps: unknown) => {
  if (!Array.isArray(steps)) return [];

  return steps.map((step, index) => {
    const item = step as Record<string, unknown>;
    return {
      name:
        typeof item.name === "string" && item.name.trim()
          ? item.name.trim()
          : `Step ${index + 1}`,
      agentId: item.agentId,
      toolId: item.toolId || undefined,
      inputTemplate:
        typeof item.inputTemplate === "string" ? item.inputTemplate : "",
      continueOnError: Boolean(item.continueOnError),
    };
  });
};

export const listWorkflows = async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    if (!userId) return res.status(401).json({ success: false, message: "Authentication required" });

    const workflows = await Workflow.find({ createdBy: userId })
      .populate("steps.agentId", "name status model riskLevel")
      .populate("steps.toolId", "name status type riskLevel requiresApproval")
      .sort({ updatedAt: -1 });

    return res.json({ success: true, data: workflows });
  } catch (error) {
    console.error("listWorkflows error:", error);
    return res.status(500).json({ success: false, message: "Failed to load workflows" });
  }
};

export const getWorkflow = async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    const { id } = req.params;
    if (!userId) return res.status(401).json({ success: false, message: "Authentication required" });
    if (!mongoose.isValidObjectId(id)) return res.status(400).json({ success: false, message: "Invalid workflow id" });

    const workflow = await Workflow.findOne({ _id: id, createdBy: userId })
      .populate("steps.agentId", "name status model riskLevel")
      .populate("steps.toolId", "name status type riskLevel requiresApproval");

    if (!workflow) return res.status(404).json({ success: false, message: "Workflow not found" });
    return res.json({ success: true, data: workflow });
  } catch (error) {
    console.error("getWorkflow error:", error);
    return res.status(500).json({ success: false, message: "Failed to load workflow" });
  }
};

export const createWorkflow = async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    if (!userId) return res.status(401).json({ success: false, message: "Authentication required" });

    const { name, description = "", status = "DRAFT", triggerType = "MANUAL" } = req.body;
    if (!name || typeof name !== "string" || name.trim().length < 2) {
      return res.status(400).json({ success: false, message: "Workflow name is required" });
    }

    const workflow = await Workflow.create({
      name: name.trim(),
      description,
      status,
      triggerType,
      steps: normalizeSteps(req.body.steps),
      createdBy: userId,
    });

    return res.status(201).json({ success: true, data: workflow });
  } catch (error) {
    console.error("createWorkflow error:", error);
    return res.status(500).json({ success: false, message: "Failed to create workflow" });
  }
};

export const updateWorkflow = async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    const { id } = req.params;
    if (!userId) return res.status(401).json({ success: false, message: "Authentication required" });
    if (!mongoose.isValidObjectId(id)) return res.status(400).json({ success: false, message: "Invalid workflow id" });

    const allowed = ["name", "description", "status", "triggerType"] as const;
    const update: Record<string, unknown> = {};
    for (const field of allowed) {
      if (field in req.body) update[field] = req.body[field];
    }
    if ("steps" in req.body) update.steps = normalizeSteps(req.body.steps);

    const workflow = await Workflow.findOneAndUpdate(
      { _id: id, createdBy: userId },
      { $set: update },
      { new: true, runValidators: true }
    )
      .populate("steps.agentId", "name status model riskLevel")
      .populate("steps.toolId", "name status type riskLevel requiresApproval");

    if (!workflow) return res.status(404).json({ success: false, message: "Workflow not found" });
    return res.json({ success: true, data: workflow });
  } catch (error) {
    console.error("updateWorkflow error:", error);
    return res.status(500).json({ success: false, message: "Failed to update workflow" });
  }
};

export const deleteWorkflow = async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    const { id } = req.params;
    if (!userId) return res.status(401).json({ success: false, message: "Authentication required" });
    if (!mongoose.isValidObjectId(id)) return res.status(400).json({ success: false, message: "Invalid workflow id" });

    const result = await Workflow.deleteOne({ _id: id, createdBy: userId });
    if (!result.deletedCount) return res.status(404).json({ success: false, message: "Workflow not found" });

    return res.json({ success: true, message: "Workflow deleted" });
  } catch (error) {
    console.error("deleteWorkflow error:", error);
    return res.status(500).json({ success: false, message: "Failed to delete workflow" });
  }
};


/*
 * =========================================================
 * WORKFLOW EXECUTION
 * =========================================================
 *
 * The first workflow runtime deliberately reuses the existing
 * agent-executions BullMQ queue and worker. The coordinator lives
 * in the API process and waits on each Execution document before
 * advancing to the next workflow step. This keeps the existing
 * single-agent runtime and governance/approval logic unchanged.
 */

const REDIS_URL =
  process.env.REDIS_URL || "redis://localhost:6379";

const executionQueue = new Queue("agent-executions", {
  connection: { url: REDIS_URL },
});

function sameObjectId(a: unknown, b: unknown): boolean {
  return String(a ?? "") === String(b ?? "");
}

function getRefId(value: unknown): string {
  if (!value) return "";
  if (typeof value === "string") return value;
  if (typeof value === "object" && value !== null && "_id" in value) {
    return String((value as { _id?: unknown })._id ?? "");
  }
  return String(value);
}

function getWorkflowStepRoleInstructions(stepIndex: number): string {
  if (stepIndex === 0) {
    return [
      "STEP ROLE: CUSTOMER REQUEST ANALYSIS",
      "",
      "Your job in this step is ANALYSIS, not final resolution.",
      "Do not answer the customer's original request directly.",
      "Do not invent facts or live data.",
      "Extract and explain:",
      "1. The customer's main problem/request.",
      "2. The customer's intent or goal.",
      "3. What information is needed to resolve it.",
      "4. Any important constraints, missing information, or assumptions.",
      "",
      "Return a concise internal analysis that the next workflow step can use.",
    ].join("\n");
  }

  if (stepIndex === 1) {
    return [
      "STEP ROLE: INVESTIGATION",
      "",
      "Your job in this step is INVESTIGATION, not final resolution.",
      "Use the configured tool when the request requires live or external information.",
      "Separate verified tool results from assumptions.",
      "Do not write a polished customer-facing answer.",
      "Return an investigation report containing:",
      "1. What was investigated.",
      "2. Evidence or tool results obtained.",
      "3. Important findings.",
      "4. Any limitations or missing information.",
      "",
      "The next workflow step will use this report to prepare the final response.",
    ].join("\n");
  }

  return [
    "STEP ROLE: FINAL RESOLUTION",
    "",
    "Your job in this step is to prepare the FINAL customer-facing resolution.",
    "Use the original request, the analysis, and the investigation findings.",
    "Do not simply copy the previous step output.",
    "Synthesize the relevant findings into a clear, professional answer.",
    "Only state facts supported by the workflow context.",
    "If information is missing, say so rather than inventing it.",
    "",
    "Return only the final resolution that can be shown to the customer.",
  ].join("\n");
}

function renderWorkflowInput(
  template: string,
  workflowInput: string,
  previousOutput: string,
  stepIndex: number,
  workflowName: string
): string {
  const replacements: Record<string, string> = {
    "{{input}}": workflowInput,
    "{{workflow_input}}": workflowInput,
    "{{previous_output}}": previousOutput,
    "{{previous_step_output}}": previousOutput,
    "{{step_number}}": String(stepIndex + 1),
    "{{workflow_name}}": workflowName,
  };

  let rendered = template || "Complete this workflow step using the provided workflow context.";

  for (const [key, value] of Object.entries(replacements)) {
    rendered = rendered.split(key).join(value);
  }

  const sections = [
    `WORKFLOW: ${workflowName}`,
    `CURRENT STEP: ${stepIndex + 1}`,
    "",
    getWorkflowStepRoleInstructions(stepIndex),
    "",
    "ORIGINAL USER REQUEST:",
    workflowInput,
  ];

  if (previousOutput) {
    sections.push(
      "",
      "PREVIOUS STEP OUTPUT:",
      previousOutput
    );
  }

  sections.push(
    "",
    "CURRENT STEP INSTRUCTIONS:",
    rendered.trim(),
    "",
    "OUTPUT REQUIREMENT:",
    stepIndex === 0
      ? "Produce internal analysis only. Do not provide the final customer answer."
      : stepIndex === 1
      ? "Produce investigation findings only. Do not provide the final customer answer."
      : "Produce the final customer-facing resolution only."
  );

  return sections.join("\n").slice(0, 12000);
}

async function waitForExecutionTerminal(executionId: string): Promise<any> {
  const maxAttempts = 450; // about 15 minutes at 2 seconds per check

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const execution = await Execution.findById(executionId);

    if (!execution) {
      throw new Error("Workflow step execution was deleted or could not be found.");
    }

    if (execution.status === "WAITING_APPROVAL") {
      return execution;
    }

    if (
      execution.status === "QUEUED" ||
      execution.status === "RUNNING"
    ) {
      await new Promise((resolve) => setTimeout(resolve, 2000));
      continue;
    }

    return execution;
  }

  throw new Error(
    "Workflow step timed out while waiting for the agent execution to finish."
  );
}


async function processWorkflowRun(runId: string) {
  const run = await WorkflowRun.findById(runId);
  if (!run) return;

  try {
    const workflow = await Workflow.findOne({
      _id: run.workflowId,
      createdBy: run.userId,
    });

    if (!workflow) {
      run.status = "FAILED";
      run.error = "Workflow no longer exists.";
      run.completedAt = new Date();
      await run.save();
      return;
    }

    run.status = "RUNNING";
    run.startedAt = run.startedAt || new Date();
    await run.save();

    for (let index = 0; index < workflow.steps.length; index += 1) {
      run.currentStepIndex = index;
      const step = workflow.steps[index];
      const agentId = getRefId(step.agentId);
      const toolId = getRefId(step.toolId);

      const agent = await Agent.findById(agentId);
      if (!agent) throw new Error(`Step ${index + 1}: agent not found.`);
      if (agent.status !== "ACTIVE") {
        throw new Error(`Step ${index + 1}: agent "${agent.name}" is not ACTIVE.`);
      }

      let tool: any = null;
      if (toolId) {
        tool = await Tool.findById(toolId);
        if (!tool) throw new Error(`Step ${index + 1}: selected tool was not found.`);

        const assigned = Array.isArray((agent as any).tools)
          ? (agent as any).tools.some((id: unknown) => sameObjectId(id, tool._id))
          : false;

        if (!assigned) {
          throw new Error(
            `Step ${index + 1}: tool "${tool.name}" is not assigned to agent "${agent.name}".`
          );
        }
      }

      const previousOutput = index > 0
        ? (run.stepRuns[index - 1]?.output || "")
        : "";

      const stepInput = renderWorkflowInput(
        step.inputTemplate || "",
        run.input,
        previousOutput,
        index,
        workflow.name
      );

      // The current worker routes tools from the execution input. Include the
      // explicitly attached workflow tool name so the worker can select that
      // configured capability while still applying the normal governance layer.
      const runtimeInput = tool
        ? `${stepInput}\n\nWORKFLOW TOOL CAPABILITY:\nThis step explicitly uses the configured tool "${tool.name}" when executing the step.`
        : stepInput;

      const stepRun = run.stepRuns[index];
      stepRun.status = "QUEUED";
      stepRun.name = step.name;
      stepRun.agentId = agent._id;
      stepRun.toolId = tool?._id;
      stepRun.input = runtimeInput;
      stepRun.error = "";
      stepRun.output = "";
      stepRun.startedAt = new Date();
      stepRun.completedAt = undefined;

      await run.save();

      const agentVersion = await pinCurrentAgentVersion(
        agent,
        run.userId.toString()
      );

      const execution = await Execution.create({
        agentId: agent._id,
        ...(agentVersion && { agentVersionId: agentVersion._id }),
        userId: run.userId,
        input: runtimeInput,
        status: "QUEUED",
        pricing: getModelPricing(agentVersion?.model ?? agent.model),
      });

      stepRun.executionId = execution._id;
      stepRun.status = "RUNNING";
      await run.save();

      await AuditLog.create({
        eventType: "EXECUTION_STARTED",
        outcome: "INFO",
        executionId: execution._id,
        agentId: agent._id,
        userId: run.userId,
        toolId: tool?._id,
        agentName: agent.name,
        toolName: tool?.name,
        action: "WORKFLOW_STEP_STARTED",
        riskLevel: tool?.riskLevel || agent.riskLevel,
        requiresApproval: Boolean(tool?.requiresApproval),
        inputSummary: run.input.slice(0, 4000),
        decisionReason: `Workflow "${workflow.name}" step ${index + 1} started.`,
        metadata: {
          workflowRunId: run._id.toString(),
          workflowId: workflow._id.toString(),
          workflowStepIndex: index,
          workflowStepName: step.name,
        },
      });

      await executionQueue.add("execute-agent", {
        executionId: execution._id.toString(),
        agentId: agent._id.toString(),
        ...(agentVersion && { agentVersionId: agentVersion._id.toString() }),
        userId: run.userId.toString(),
        input: runtimeInput,
      });

      while (true) {
        const latest = await waitForExecutionTerminal(execution._id.toString());

        if (latest.status === "WAITING_APPROVAL") {
          run.status = "WAITING_APPROVAL";
          stepRun.status = "WAITING_APPROVAL";
          stepRun.output = latest.output || "";
          await run.save();
          continue;
        }

        if (latest.status === "QUEUED" || latest.status === "RUNNING") {
          run.status = "RUNNING";
          await run.save();
          continue;
        }

        stepRun.output = latest.output || "";
        stepRun.error = latest.error || "";
        stepRun.completedAt = latest.completedAt || new Date();

        if (latest.status === "COMPLETED") {
          stepRun.status = "COMPLETED";
          run.status = "RUNNING";
          await run.save();
          break;
        }

        if (latest.status === "BLOCKED") {
          stepRun.status = "BLOCKED";
        } else {
          stepRun.status = "FAILED";
        }

        await run.save();

        if (!step.continueOnError) {
          run.status = "FAILED";
          run.error =
            latest.error ||
            latest.output ||
            `Workflow step ${index + 1} did not complete successfully.`;
          run.finalOutput = latest.output || "";
          run.completedAt = new Date();
          await run.save();

          await AuditLog.create({
            eventType: "EXECUTION_FAILED",
            outcome: latest.status === "BLOCKED" ? "BLOCKED" : "FAILED",
            executionId: execution._id,
            agentId: agent._id,
            userId: run.userId,
            toolId: tool?._id,
            agentName: agent.name,
            toolName: tool?.name,
            action: "WORKFLOW_STEP_FAILED",
            inputSummary: run.input.slice(0, 4000),
            decisionReason: run.error,
            metadata: {
              workflowRunId: run._id.toString(),
              workflowStepIndex: index,
              workflowStepName: step.name,
            },
          });

          return;
        }

        // continueOnError=true: move to the next step with the available output.
        break;
      }
    }

    const finalStep = run.stepRuns[run.stepRuns.length - 1];
    run.status = "COMPLETED";
    run.finalOutput = finalStep?.output || "";
    run.error = "";
    run.currentStepIndex = Math.max(workflow.steps.length - 1, 0);
    run.completedAt = new Date();
    await run.save();

    await AuditLog.create({
      eventType: "EXECUTION_COMPLETED",
      outcome: "SUCCESS",
      userId: run.userId,
      action: "WORKFLOW_COMPLETED",
      inputSummary: run.input.slice(0, 4000),
      decisionReason: `Workflow "${workflow.name}" completed successfully.`,
      metadata: {
        workflowRunId: run._id.toString(),
        workflowId: workflow._id.toString(),
        stepCount: workflow.steps.length,
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown workflow execution error";
    run.status = "FAILED";
    run.error = message;
    run.completedAt = new Date();
    await run.save();

    await AuditLog.create({
      eventType: "EXECUTION_FAILED",
      outcome: "FAILED",
      userId: run.userId,
      action: "WORKFLOW_FAILED",
      inputSummary: run.input.slice(0, 4000),
      decisionReason: message,
      metadata: {
        workflowRunId: run._id.toString(),
        workflowId: run.workflowId.toString(),
      },
    });

    console.error(`Workflow run ${runId} failed:`, error);
  }
}

export const runWorkflow = async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    const { id } = req.params;
    const input = typeof req.body?.input === "string" ? req.body.input.trim() : "";

    if (!userId) return res.status(401).json({ success: false, message: "Authentication required" });
    if (!mongoose.isValidObjectId(id)) return res.status(400).json({ success: false, message: "Invalid workflow id" });
    if (!input) return res.status(400).json({ success: false, message: "Workflow input is required" });

    const workflow = await Workflow.findOne({ _id: id, createdBy: userId });
    if (!workflow) return res.status(404).json({ success: false, message: "Workflow not found" });
    if (workflow.status !== "ACTIVE") {
      return res.status(409).json({ success: false, message: "Only ACTIVE workflows can be run." });
    }
    if (!workflow.steps.length) {
      return res.status(400).json({ success: false, message: "The workflow has no steps." });
    }

    const stepRuns = [];

    for (let index = 0; index < workflow.steps.length; index += 1) {
      const step = workflow.steps[index];
      const agentId = getRefId(step.agentId);
      const toolId = getRefId(step.toolId);
      const agent = await Agent.findById(agentId);

      if (!agent) {
        return res.status(400).json({ success: false, message: `Step ${index + 1}: agent not found.` });
      }
      if (agent.status !== "ACTIVE") {
        return res.status(400).json({ success: false, message: `Step ${index + 1}: agent "${agent.name}" is not ACTIVE.` });
      }

      let tool: any = null;
      if (toolId) {
        tool = await Tool.findById(toolId);
        if (!tool) {
          return res.status(400).json({ success: false, message: `Step ${index + 1}: selected tool was not found.` });
        }
        const assigned = Array.isArray((agent as any).tools)
          ? (agent as any).tools.some((assignedId: unknown) => sameObjectId(assignedId, tool._id))
          : false;
        if (!assigned) {
          return res.status(400).json({
            success: false,
            message: `Step ${index + 1}: ${tool.name} is not assigned to ${agent.name}.`,
          });
        }
      }

      stepRuns.push({
        stepId: step._id,
        stepIndex: index,
        name: step.name,
        agentId: agent._id,
        toolId: tool?._id,
        status: "QUEUED",
        input,
      });
    }

    const run = await WorkflowRun.create({
      workflowId: workflow._id,
      userId,
      workflowName: workflow.name,
      status: "QUEUED",
      input,
      currentStepIndex: 0,
      stepRuns,
    });

    await AuditLog.create({
      eventType: "EXECUTION_STARTED",
      outcome: "INFO",
      userId,
      action: "WORKFLOW_STARTED",
      inputSummary: input.slice(0, 4000),
      decisionReason: `Workflow "${workflow.name}" started.`,
      metadata: {
        workflowRunId: run._id.toString(),
        workflowId: workflow._id.toString(),
        stepCount: workflow.steps.length,
      },
    });

    void processWorkflowRun(run._id.toString());

    return res.status(202).json({
      success: true,
      message: "Workflow execution started.",
      data: run,
    });
  } catch (error) {
    console.error("runWorkflow error:", error);
    return res.status(500).json({ success: false, message: "Failed to start workflow execution" });
  }
};

export const getWorkflowRuns = async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    const { id } = req.params;
    if (!userId) return res.status(401).json({ success: false, message: "Authentication required" });
    if (!mongoose.isValidObjectId(id)) return res.status(400).json({ success: false, message: "Invalid workflow id" });

    const workflow = await Workflow.findOne({ _id: id, createdBy: userId });
    if (!workflow) return res.status(404).json({ success: false, message: "Workflow not found" });

    const runs = await WorkflowRun.find({ workflowId: id, userId })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();

    return res.json({ success: true, data: runs });
  } catch (error) {
    console.error("getWorkflowRuns error:", error);
    return res.status(500).json({ success: false, message: "Failed to load workflow runs" });
  }
};

export const getWorkflowRun = async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    const { runId } = req.params;
    if (!userId) return res.status(401).json({ success: false, message: "Authentication required" });
    if (!mongoose.isValidObjectId(runId)) return res.status(400).json({ success: false, message: "Invalid workflow run id" });

    const run = await WorkflowRun.findOne({ _id: runId, userId }).lean();
    if (!run) return res.status(404).json({ success: false, message: "Workflow run not found" });

    return res.json({ success: true, data: run });
  } catch (error) {
    console.error("getWorkflowRun error:", error);
    return res.status(500).json({ success: false, message: "Failed to load workflow run" });
  }
};
