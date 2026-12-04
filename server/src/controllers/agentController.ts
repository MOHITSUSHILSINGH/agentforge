import {

  Request,

  Response,

} from "express";



import mongoose, {

  isValidObjectId,

} from "mongoose";



import { Agent } from "../models/Agent";

import Tool from "../models/Tool";
import KnowledgeBase from "../models/KnowledgeBase";
import AgentVersion from "../models/AgentVersion";
import {
  captureAgentConfiguration,
  configurationsEqual,
  createAgentVersion,
} from "../services/agentVersion.service";

/*

 * =========================================================

    const originalConfiguration = captureAgentConfiguration(agent);
    const latestStoredVersion = await AgentVersion.findOne({ agentId: agent._id })
      .sort({ versionNumber: -1 })
      .lean() as any;
 * HELPERS

 * =========================================================

 */



function getUserId(

  req: Request

): string {

  return String(

    (req as any).userId || ""

  );

}



function normalizeIds(

  value: unknown

): string[] {

  if (!Array.isArray(value)) {

    return [];

  }



  return value

    .map((item: any) => {

      if (typeof item === "string") {

        return item;

      }



      if (

        item &&

        typeof item === "object" &&

        typeof item._id === "string"

      ) {

        return item._id;

      }



      return "";

    })

    .filter(Boolean);

}

function normalizeLegacyAgentModel(agent: any) {
  if (agent?.get?.("model") === "gpt-4o-mini") {
    agent.set("model", "gemma3:1b");
    return agent.save();
  }
  return Promise.resolve(agent);
}



/*

 * =========================================================

 * KNOWLEDGE BASE OWNERSHIP CHECK

 * =========================================================

 *

 * We intentionally use the MongoDB collection directly

 * instead of importing the KnowledgeBase model.

 *

 * This avoids model export/import mismatches while still

 * checking that the selected Knowledge Bases belong to

 * the authenticated user.

 */



async function validateKnowledgeBaseOwnership(
  knowledgeBaseIds: string[],
  userId: string
): Promise<boolean> {
  if (knowledgeBaseIds.length === 0) {
    return true;
  }

  if (!userId || !isValidObjectId(userId)) {
    return false;
  }

  const objectIds = knowledgeBaseIds.map(
    (id) => new mongoose.Types.ObjectId(id)
  );

  const knowledgeBases = await KnowledgeBase.find({
    _id: { $in: objectIds },
    ownerId: new mongoose.Types.ObjectId(userId),
  }).select({ _id: 1 });

  return knowledgeBases.length === objectIds.length;
}


export async function listAgents(

  req: Request,

  res: Response

) {

  try {

    const agents =

      await Agent.find()

        .populate("tools")

        .sort({

          createdAt: -1,

        });

  await Promise.all(agents.map(normalizeLegacyAgentModel));



    return res.status(200).json({

      success: true,

      data: agents,

    });

  } catch (error) {

    console.error(

      "Failed to list agents:",

      error

    );



    return res.status(500).json({

      success: false,

      message:

        "Failed to load agents.",

    });

  }

}



/*

 * =========================================================

 * GET SINGLE AGENT

 * =========================================================

 */



export async function getAgent(

  req: Request,

  res: Response

) {

  try {

    const { id } =

      req.params;



    if (

      !isValidObjectId(id)

    ) {

      return res.status(400).json({

        success: false,

        message:

          "Invalid agent ID.",

      });

    }



    const agent =

      await Agent.findById(

        id

      ).populate("tools");



    if (!agent) {

      return res.status(404).json({

        success: false,

        message:

          "Agent not found.",

      });

    }

  await normalizeLegacyAgentModel(agent);



    return res.status(200).json({

      success: true,

      data: agent,

    });

  } catch (error) {

    console.error(

      "Failed to get agent:",

      error

    );



    return res.status(500).json({

      success: false,

      message:

        "Failed to load agent.",

    });

  }

}



/*

 * =========================================================

 * CREATE AGENT

 * =========================================================

 */



export async function createAgent(

  req: Request,

  res: Response

) {

  try {

    const userId =

      getUserId(req);



    const {

      name,

      description,

      instructions,

      model,

      temperature,

      status,

      riskLevel,

      tools,

      knowledgeBaseIds,

    } = req.body;



    /*

     * -------------------------------------------------------

     * BASIC VALIDATION

     * -------------------------------------------------------

     */



    if (

      typeof name !== "string" ||

      !name.trim()

    ) {

      return res.status(400).json({

        success: false,

        message:

          "Agent name is required.",

      });

    }



    if (

      typeof instructions !==

        "string" ||

      !instructions.trim()

    ) {

      return res.status(400).json({

        success: false,

        message:

          "System instructions are required.",

      });

    }



    /*

     * -------------------------------------------------------

     * TOOLS

     * -------------------------------------------------------

     */



    const toolIds =

      normalizeIds(tools);



    for (

      const toolId of toolIds

    ) {

      if (

        !isValidObjectId(

          toolId

        )

      ) {

        return res.status(400).json({

          success: false,

          message:

            `Invalid tool ID: ${toolId}`,

        });

      }

    }



    if (

      toolIds.length > 0

    ) {

      const toolCount =

        await Tool.countDocuments({

          _id: {

            $in: toolIds,

          },

        });



      if (

        toolCount !==

        toolIds.length

      ) {

        return res.status(400).json({

          success: false,

          message:

            "One or more selected tools do not exist.",

        });

      }

    }



    /*

     * -------------------------------------------------------

     * KNOWLEDGE BASES

     * -------------------------------------------------------

     */



    const normalizedKnowledgeBaseIds =

      normalizeIds(

        knowledgeBaseIds

      );



    for (

      const knowledgeBaseId

      of normalizedKnowledgeBaseIds

    ) {

      if (

        !isValidObjectId(

          knowledgeBaseId

        )

      ) {

        return res.status(400).json({

          success: false,

          message:

            `Invalid knowledge base ID: ${knowledgeBaseId}`,

        });

      }

    }



    /*

     * Verify ownership.

     */



    const knowledgeBasesValid =

      await validateKnowledgeBaseOwnership(

        normalizedKnowledgeBaseIds,

        userId

      );



    if (

      !knowledgeBasesValid

    ) {

      return res.status(403).json({

        success: false,

        message:

          "One or more selected knowledge bases are not available to this user.",

      });

    }



    /*

     * -------------------------------------------------------

     * CREATE

     * -------------------------------------------------------

     */



    const agent =

      await Agent.create({

        name:

          name.trim(),



        description:

          typeof description ===

          "string"

            ? description.trim()

            : "",



        instructions:

          instructions.trim(),



        model:

          typeof model ===

          "string"

            ? model

            : "gemma3:1b",



        temperature:

          typeof temperature ===

          "number"

            ? temperature

            : 0.7,



        status:

          status || "DRAFT",



        riskLevel:

          riskLevel || "LOW",



        tools:

          toolIds,



        knowledgeBaseIds:

          normalizedKnowledgeBaseIds,

      });



    /*

     * Populate tools for response.

     * Knowledge Base IDs remain available

     * directly on the agent document.

     */



    const initialVersion = await createAgentVersion({
      agent,
      createdBy: userId,
      versionNumber: 1,
      changeNotes: "Initial agent configuration",
    });
    agent.currentVersionId = initialVersion._id as any;
    agent.versionNumber = initialVersion.versionNumber;
    await agent.save();

    const populatedAgent =
      await Agent.findById(
        agent._id
      ).populate("tools");



    return res.status(201).json({

      success: true,

      message:

        "Agent created successfully.",

      data:

        populatedAgent ||

        agent,

    });

  } catch (error: any) {

    console.error(

      "Failed to create agent:",

      error

    );



    return res.status(500).json({

      success: false,

      message:

        error?.message ||

        "Failed to create agent.",

    });

  }

}



/*

 * =========================================================

 * UPDATE AGENT

 * =========================================================

 */



export async function updateAgent(

  req: Request,

  res: Response

) {

  try {

    const { id } =

      req.params;



    const userId =

      getUserId(req);



    if (

      !isValidObjectId(id)

    ) {

      return res.status(400).json({

        success: false,

        message:

          "Invalid agent ID.",

      });

    }



    const agent =

      await Agent.findById(

        id

      );



    if (!agent) {

      return res.status(404).json({

        success: false,

        message:

          "Agent not found.",

      });

    }

    const originalConfiguration = captureAgentConfiguration(agent);
    const latestStoredVersion = await AgentVersion.findOne({ agentId: agent._id })
      .sort({ versionNumber: -1 })
      .lean() as any;

    const {

      name,

      description,

      instructions,

      model,

      temperature,

      status,

      riskLevel,

      tools,

      knowledgeBaseIds,

    } = req.body;



    /*

     * -------------------------------------------------------

     * BASIC FIELDS

     * -------------------------------------------------------

     */



    if (

      name !== undefined

    ) {

      if (

        typeof name !== "string" ||

        !name.trim()

      ) {


        return res.status(400).json({

          success: false,

          message:

            "Agent name cannot be empty.",

        });

      }



      agent.name =

        name.trim();

    }



    if (

      description !== undefined

    ) {

      agent.description =

        typeof description ===

        "string"

          ? description.trim()

          : "";

    }



    if (

      instructions !== undefined

    ) {

      if (

        typeof instructions !==

          "string" ||

        !instructions.trim()

      ) {

        return res.status(400).json({

          success: false,

          message:

            "System instructions cannot be empty.",

        });

      }



      agent.instructions =

        instructions.trim();

    }



    if (

      model !== undefined

    ) {

      if (

        typeof model !==

        "string"

      ) {

        return res.status(400).json({

          success: false,

          message:

            "Invalid model.",

        });

      }



      agent.set("model", model);

    }



    if (

      temperature !== undefined

    ) {

      if (

        typeof temperature !==

          "number" ||

        temperature < 0 ||

        temperature > 2

      ) {

        return res.status(400).json({

          success: false,

          message:

            "Temperature must be between 0 and 2.",

        });

      }



      agent.temperature =

        temperature;

    }



    if (

      status !== undefined

    ) {

      if (

        ![

          "DRAFT",

          "ACTIVE",

          "PAUSED",

        ].includes(status)

      ) {

        return res.status(400).json({

          success: false,

          message:

            "Invalid agent status.",

        });

      }



      agent.status =

        status;

    }



    if (

      riskLevel !== undefined

    ) {

      if (

        ![

          "LOW",

          "MEDIUM",

          "HIGH",

          "CRITICAL",

        ].includes(

          riskLevel

        )

      ) {

        return res.status(400).json({

          success: false,

          message:

            "Invalid risk level.",

        });

      }



      agent.riskLevel =

        riskLevel;

    }



    /*

     * -------------------------------------------------------

     * UPDATE TOOLS

     * -------------------------------------------------------

     */



    if (

      tools !== undefined

    ) {

      const toolIds =

        normalizeIds(tools);



      for (

        const toolId of toolIds

      ) {

        if (

          !isValidObjectId(

            toolId

          )

        ) {

          return res.status(400).json({

            success: false,

            message:

              `Invalid tool ID: ${toolId}`,

          });

        }

      }



      if (

        toolIds.length > 0

      ) {

        const toolCount =

          await Tool.countDocuments({

            _id: {

              $in: toolIds,

            },

          });



        if (

          toolCount !==

          toolIds.length

        ) {

          return res.status(400).json({

            success: false,

            message:

              "One or more selected tools do not exist.",

          });

        }

      }



      agent.tools =

        toolIds as any;

    }



    /*

     * -------------------------------------------------------

     * UPDATE KNOWLEDGE BASES

     * -------------------------------------------------------

     */



    if (

      knowledgeBaseIds !==

      undefined

    ) {

      const normalizedKnowledgeBaseIds =

        normalizeIds(

          knowledgeBaseIds

        );



      /*

       * Validate IDs.

       */



      for (

        const knowledgeBaseId

        of normalizedKnowledgeBaseIds

      ) {

        if (

          !isValidObjectId(

            knowledgeBaseId

          )

        ) {

          return res.status(400).json({

            success: false,

            message:

              `Invalid knowledge base ID: ${knowledgeBaseId}`,

          });

        }

      }



      /*

       * Verify ownership.

       */



      const knowledgeBasesValid =

        await validateKnowledgeBaseOwnership(

          normalizedKnowledgeBaseIds,

          userId

        );



      if (

        !knowledgeBasesValid

      ) {

        return res.status(403).json({

          success: false,

          message:

            "One or more selected knowledge bases are not available to this user.",

        });

      }



      /*

       * [] intentionally removes all

       * Knowledge Base assignments.

       */



      agent.knowledgeBaseIds =

        normalizedKnowledgeBaseIds as any;

    }



    /*

     * -------------------------------------------------------

     * SAVE

     * -------------------------------------------------------

     */



    const nextConfiguration = captureAgentConfiguration(agent);
    const configurationChanged = !configurationsEqual(
      originalConfiguration,
      nextConfiguration
    );
    let currentVersion = latestStoredVersion;

    if (!currentVersion) {
      currentVersion = await createAgentVersion({
        agent,
        createdBy: userId,
        versionNumber: 1,
        changeNotes: "Initial configuration snapshot",
        configuration: originalConfiguration,
      });
    }

    if (req.body?.forceNewVersion === true) {
      currentVersion = await createAgentVersion({
        agent,
        createdBy: userId,
        versionNumber: currentVersion.versionNumber + 1,
        changeNotes:
          typeof req.body?.changeNotes === "string" && req.body.changeNotes.trim()
            ? req.body.changeNotes
            : configurationChanged
              ? "Agent configuration updated"
              : "Manual configuration snapshot",
        configuration: nextConfiguration,
      });
    }

    agent.currentVersionId = currentVersion._id as any;
    agent.versionNumber = currentVersion.versionNumber;
    await agent.save();



    /*

     * Return updated agent.

     */



    const updatedAgent =

      await Agent.findById(

        agent._id

      ).populate("tools");



    return res.status(200).json({

      success: true,

      message:

        "Agent updated successfully.",

      data:

        updatedAgent ||

        agent,

    });

  } catch (error: any) {

    console.error(

      "Failed to update agent:",

      error

    );



    return res.status(500).json({

      success: false,

      message:

        error?.message ||

        "Failed to update agent.",

    });

  }

}



/*

 * =========================================================

 * DELETE AGENT

 * =========================================================

 */



export async function listAgentVersions(
  req: Request,
  res: Response
) {
  try {
    const agentId = String(req.params.id ?? "");
    if (!isValidObjectId(agentId)) {
      return res.status(400).json({ success: false, message: "Invalid agent ID." });
    }

    const agent = await Agent.findById(agentId);
    if (!agent) {
      return res.status(404).json({ success: false, message: "Agent not found." });
    }

    let versions = await AgentVersion.find({ agentId })
      .sort({ versionNumber: -1 })
      .populate("tools", "name type status")
      .populate("knowledgeBaseIds", "name status")
      .populate("createdBy", "name email")
      .lean();

    if (versions.length === 0) {
      await createAgentVersion({
        agent,
        createdBy: getUserId(req),
        versionNumber: 1,
        changeNotes: "Initial configuration snapshot",
      });
      const initialVersion = await AgentVersion.findOne({
        agentId,
        versionNumber: 1,
      });
      if (initialVersion) {
        agent.currentVersionId = initialVersion._id as any;
        agent.versionNumber = initialVersion.versionNumber;
        await agent.save();
      }
      versions = await AgentVersion.find({ agentId })
        .sort({ versionNumber: -1 })
        .populate("tools", "name type status")
        .populate("knowledgeBaseIds", "name status")
        .populate("createdBy", "name email")
        .lean();
    }

    return res.status(200).json({
      success: true,
      data: {
        currentVersionId: agent.currentVersionId,
        versionNumber: agent.versionNumber ?? 0,
        versions,
      },
    });
  } catch (error) {
    console.error("Failed to list agent versions:", error);
    return res.status(500).json({ success: false, message: "Failed to load agent versions." });
  }
}

export async function restoreAgentVersion(
  req: Request,
  res: Response
) {
  try {
    const agentId = String(req.params.id ?? "");
    const versionId = String(req.params.versionId ?? "");
    const userId = getUserId(req);

    if (!isValidObjectId(agentId) || !isValidObjectId(versionId)) {
      return res.status(400).json({ success: false, message: "Invalid agent or version ID." });
    }

    const [agent, sourceVersion] = await Promise.all([
      Agent.findById(agentId),
      AgentVersion.findOne({ _id: versionId, agentId }),
    ]);

    if (!agent || !sourceVersion) {
      return res.status(404).json({ success: false, message: "Agent version not found." });
    }

    agent.name = sourceVersion.name;
    agent.description = sourceVersion.description;
    agent.instructions = sourceVersion.instructions;
    agent.set(
      "model",
      sourceVersion.model === "gpt-4o-mini"
        ? "gemma3:1b"
        : sourceVersion.model
    );
    agent.temperature = sourceVersion.temperature;
    agent.status = sourceVersion.status as any;
    agent.riskLevel = sourceVersion.riskLevel as any;
    agent.tools = sourceVersion.tools as any;
    agent.knowledgeBaseIds = sourceVersion.knowledgeBaseIds as any;

    const restoredVersion = await createAgentVersion({
      agent,
      createdBy: userId,
      changeNotes: `Restored configuration from version ${sourceVersion.versionNumber}`,
    });
    agent.currentVersionId = restoredVersion._id as any;
    agent.versionNumber = restoredVersion.versionNumber;
    await agent.save();

    const updatedAgent = await Agent.findById(agent._id).populate("tools");
    return res.status(200).json({
      success: true,
      message: `Version ${sourceVersion.versionNumber} restored as version ${restoredVersion.versionNumber}.`,
      data: updatedAgent ?? agent,
    });
  } catch (error) {
    console.error("Failed to restore agent version:", error);
    return res.status(500).json({ success: false, message: "Failed to restore agent version." });
  }
}

export async function deleteAgent(

  req: Request,

  res: Response

) {

  try {

    const { id } =

      req.params;



    if (

      !isValidObjectId(id)

    ) {

      return res.status(400).json({

        success: false,

        message:

          "Invalid agent ID.",

      });

    }



    const agent =

      await Agent.findByIdAndDelete(

        id

      );



    if (!agent) {

      return res.status(404).json({

        success: false,

        message:

          "Agent not found.",

      });

    }



    return res.status(200).json({

      success: true,

      message:

        "Agent deleted successfully.",

    });

  } catch (error) {

    console.error(

      "Failed to delete agent:",

      error

    );



    return res.status(500).json({

      success: false,

      message:

        "Failed to delete agent.",

    });

  }

}