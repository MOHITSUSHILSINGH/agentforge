import { Request, Response } from "express";
import mongoose from "mongoose";

import KnowledgeBase from "../models/KnowledgeBase";
import { searchKnowledgeBase } from "../services/knowledgeSearch.service";

function getUserId(req: Request): string {
  return (req as Request & { userId: string }).userId;
}

export async function searchKnowledgeBaseController(
  req: Request,
  res: Response
) {
  try {
    const userId = getUserId(req);
    const routeId = req.params.id;
    const id = Array.isArray(routeId) ? routeId[0] ?? "" : routeId;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid knowledge base ID.",
      });
    }
const query =
      typeof req.body?.query === "string"
        ? req.body.query.trim()
        : "";

    if (!query) {
      return res.status(400).json({
        success: false,
        message: "Search query is required.",
      });
    }

    const requestedLimit =
      Number(req.body?.limit);

    const limit = Number.isFinite(
      requestedLimit
    )
      ? requestedLimit
      : 5;

    /**
     * Security boundary:
     * the knowledge base must belong to
     * the authenticated user.
     */
    const knowledgeBase =
      await KnowledgeBase.findOne({
        _id: id,
        ownerId: userId,
      }).lean();

    if (!knowledgeBase) {
      return res.status(404).json({
        success: false,
        message: "Knowledge base not found.",
      });
    }  const results =
      await searchKnowledgeBase({
        knowledgeBaseId: id,
        ownerId: userId,
        query,
        limit,
      });

    return res.status(200).json({
      success: true,
      data: {
        query,
        count: results.length,
        results,
      },
    });
  } catch (error) {
    console.error(
      "Knowledge semantic search failed:",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Knowledge search failed.",
    });
  }
}
