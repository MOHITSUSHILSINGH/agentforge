import mongoose from "mongoose";
import AgentVersion from "../models/AgentVersion";

export interface AgentConfiguration {
  name: string;
  description: string;
  instructions: string;
  model: string;
  temperature: number;
  status: string;
  riskLevel: string;
  tools: string[];
  knowledgeBaseIds: string[];
}

function ids(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item: any) => String(item?._id ?? item));
}

export function captureAgentConfiguration(agent: any): AgentConfiguration {
  return {
    name: String(agent.name ?? ""),
    description: String(agent.description ?? ""),
    instructions: String(agent.instructions ?? ""),
    model: String(agent.get?.("model") ?? agent.model ?? ""),
    temperature: Number(agent.temperature ?? 0.7),
    status: String(agent.status ?? "DRAFT"),
    riskLevel: String(agent.riskLevel ?? "LOW"),
    tools: ids(agent.tools),
    knowledgeBaseIds: ids(agent.knowledgeBaseIds),
  };
}

export function configurationsEqual(
  left: AgentConfiguration,
  right: AgentConfiguration
): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

export async function createAgentVersion(params: {
  agent: any;
  createdBy: string;
  changeNotes?: string;
  versionNumber?: number;
  configuration?: AgentConfiguration;
}) {
  const { agent, createdBy } = params;
  const configuration =
    params.configuration ?? captureAgentConfiguration(agent);
  const maxAttempts = 5;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const lastVersion = await AgentVersion.findOne({ agentId: agent._id })
      .sort({ versionNumber: -1 })
      .select("versionNumber")
      .lean() as { versionNumber?: number } | null;
    const requestedVersionNumber =
      params.versionNumber ?? (lastVersion?.versionNumber ?? 0) + 1;
    const versionNumber = requestedVersionNumber + attempt;

    try {
      return await AgentVersion.create({
        agentId: agent._id,
        versionNumber,
        ...configuration,
        changeNotes: (params.changeNotes ?? "").trim().slice(0, 1000),
        createdBy: new mongoose.Types.ObjectId(createdBy),
      });
    } catch (error: any) {
      const isVersionConflict =
        error?.code === 11000 ||
        error?.message?.includes("duplicate key error");

      if (!isVersionConflict || attempt === maxAttempts - 1) {
        throw error;
      }
    }
  }

  throw new Error("Unable to create an agent version.");
}

export async function pinCurrentAgentVersion(agent: any, userId: string) {
  if (agent.currentVersionId) {
    const existing = await AgentVersion.findOne({
      _id: agent.currentVersionId,
      agentId: agent._id,
    });
    if (existing) {
      const liveConfiguration = captureAgentConfiguration(agent);
      const savedConfiguration: AgentConfiguration = {
        name: existing.name,
        description: existing.description,
        instructions: existing.instructions,
        model: existing.model,
        temperature: existing.temperature,
        status: existing.status,
        riskLevel: existing.riskLevel,
        tools: ids(existing.tools),
        knowledgeBaseIds: ids(existing.knowledgeBaseIds),
      };

      return configurationsEqual(liveConfiguration, savedConfiguration)
        ? existing
        : null;
    }
  }

  const version = await createAgentVersion({
    agent,
    createdBy: userId,
    changeNotes: "Initial configuration snapshot",
  });
  agent.currentVersionId = version._id;
  agent.versionNumber = version.versionNumber;
  await agent.save();
  return version;
}
