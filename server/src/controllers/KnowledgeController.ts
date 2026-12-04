import { Request, Response } from "express";
import mongoose from "mongoose";

import KnowledgeBase from "../models/KnowledgeBase";
import KnowledgeDocument from "../models/KnowledgeDocument";
import KnowledgeChunk from "../models/KnowledgeChunk";

import {
  ingestKnowledgeDocument,
  deleteKnowledgeDocumentData,
} from "../services/knowledgeIngestion.service";

function getUserId(req: Request): string {
  return (req as Request & { userId: string }).userId;
}

function getRouteParam(req: Request, name: string): string {
  const value = req.params[name];
  return Array.isArray(value) ? value[0] ?? "" : value;
}

function isValidObjectId(id: string): boolean {
  return mongoose.Types.ObjectId.isValid(id);
}

/* =========================================================
   KNOWLEDGE BASE LIST
   ========================================================= */

export async function listKnowledgeBases(
  req: Request,
  res: Response
) {
  try {
    const userId = getUserId(req);

    const knowledgeBases =
      await KnowledgeBase.find({
        ownerId: userId,
      }).sort({
        createdAt: -1,
      });

    return res.status(200).json({
      success: true,
      data: knowledgeBases,
    });
  } catch (error) {
    console.error(
      "Failed to load knowledge bases:",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        "Failed to load knowledge bases.",
    });
  }
}

/* =========================================================
   CREATE KNOWLEDGE BASE
   ========================================================= */

export async function createKnowledgeBase(
  req: Request,
  res: Response
) {
  try {
    const userId = getUserId(req);

    const name =
      typeof req.body?.name === "string"
        ? req.body.name.trim()
        : "";

    const description =
      typeof req.body?.description === "string"
        ? req.body.description.trim()
        : "";

    if (!name) {
      return res.status(400).json({
        success: false,
        message:
          "Knowledge base name is required.",
      });
    }

    if (
      name.length < 2 ||
      name.length > 120
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Knowledge base name must be between 2 and 120 characters.",
      });
    }

    const knowledgeBase =
      await KnowledgeBase.create({
        name,
        description,
        ownerId: userId,
        status: "ACTIVE",
      });

    return res.status(201).json({
      success: true,
      message:
        "Knowledge base created successfully.",
      data: knowledgeBase,
    });
  } catch (error) {
    console.error(
      "Failed to create knowledge base:",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        "Failed to create knowledge base.",
    });
  }
}

/* =========================================================
   GET KNOWLEDGE BASE
   ========================================================= */

export async function getKnowledgeBase(
  req: Request,
  res: Response
) {
  try {
    const userId = getUserId(req);
    const id = getRouteParam(req, "id");

    if (!isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message:
          "Invalid knowledge base ID.",
      });
    }

    const knowledgeBase =
      await KnowledgeBase.findOne({
        _id: id,
        ownerId: userId,
      });

    if (!knowledgeBase) {
      return res.status(404).json({
        success: false,
        message:
          "Knowledge base not found.",
      });
    }

    return res.status(200).json({
      success: true,
      data: knowledgeBase,
    });
  } catch (error) {
    console.error(
      "Failed to load knowledge base:",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        "Failed to load knowledge base.",
    });
  }
}

/* =========================================================
   UPDATE KNOWLEDGE BASE
   ========================================================= */

export async function updateKnowledgeBase(
  req: Request,
  res: Response
) {
  try {
    const userId = getUserId(req);
    const id = getRouteParam(req, "id");

    if (!isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message:
          "Invalid knowledge base ID.",
      });
    }

    const update: Record<
      string,
      unknown
    > = {};

    if (typeof req.body?.name === "string") {
      const name =
        req.body.name.trim();

      if (!name) {
        return res.status(400).json({
          success: false,
          message:
            "Knowledge base name cannot be empty.",
        });
      }

      if (
        name.length < 2 ||
        name.length > 120
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Knowledge base name must be between 2 and 120 characters.",
        });
      }

      update.name = name;
    }

    if (
      typeof req.body?.description ===
      "string"
    ) {
      update.description =
        req.body.description.trim();
    }

    if (
      req.body?.status === "ACTIVE" ||
      req.body?.status === "ARCHIVED"
    ) {
      update.status = req.body.status;
    }

    if (
      Object.keys(update).length === 0
    ) {
      return res.status(400).json({
        success: false,
        message:
          "No valid fields were provided.",
      });
    }

    const knowledgeBase =
      await KnowledgeBase.findOneAndUpdate(
        {
          _id: id,
          ownerId: userId,
        },
        update,
        {
          returnDocument: "after",
          runValidators: true,
        }
      );

    if (!knowledgeBase) {
      return res.status(404).json({
        success: false,
        message:
          "Knowledge base not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message:
        "Knowledge base updated successfully.",
      data: knowledgeBase,
    });
  } catch (error) {
    console.error(
      "Failed to update knowledge base:",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        "Failed to update knowledge base.",
    });
  }
}

/* =========================================================
   DELETE KNOWLEDGE BASE
   ========================================================= */

export async function deleteKnowledgeBase(
  req: Request,
  res: Response
) {
  try {
    const userId = getUserId(req);
    const id = getRouteParam(req, "id");

    if (!isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message:
          "Invalid knowledge base ID.",
      });
    }

    const knowledgeBase =
      await KnowledgeBase.findOne({
        _id: id,
        ownerId: userId,
      });

    if (!knowledgeBase) {
      return res.status(404).json({
        success: false,
        message:
          "Knowledge base not found.",
      });
    }

    const documents =
      await KnowledgeDocument.find({
        knowledgeBaseId: id,
        ownerId: userId,
      });

    for (const document of documents) {
      await deleteKnowledgeDocumentData({
        documentId:
          document._id.toString(),
        ownerId: userId,
      });
    }

    await KnowledgeChunk.deleteMany({
      knowledgeBaseId: id,
      ownerId: userId,
    });

    await KnowledgeDocument.deleteMany({
      knowledgeBaseId: id,
      ownerId: userId,
    });

    await KnowledgeBase.deleteOne({
      _id: id,
      ownerId: userId,
    });

    return res.status(200).json({
      success: true,
      message:
        "Knowledge base deleted successfully.",
    });
  } catch (error) {
    console.error(
      "Failed to delete knowledge base:",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        "Failed to delete knowledge base.",
    });
  }
}

/* =========================================================
   LIST DOCUMENTS
   ========================================================= */

export async function listKnowledgeDocuments(
  req: Request,
  res: Response
) {
  try {
    const userId = getUserId(req);
    const id = getRouteParam(req, "id");

    if (!isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message:
          "Invalid knowledge base ID.",
      });
    }

    const knowledgeBase =
      await KnowledgeBase.findOne({
        _id: id,
        ownerId: userId,
      });

    if (!knowledgeBase) {
      return res.status(404).json({
        success: false,
        message:
          "Knowledge base not found.",
      });
    }

    const documents =
      await KnowledgeDocument.find({
        knowledgeBaseId: id,
        ownerId: userId,
      }).sort({
        createdAt: -1,
      });

    return res.status(200).json({
      success: true,
      data: documents,
    });
  } catch (error) {
    console.error(
      "Failed to load knowledge documents:",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        "Failed to load knowledge documents.",
    });
  }
}

/* =========================================================
   UPLOAD + INGEST DOCUMENT
   ========================================================= */

export async function uploadKnowledgeDocument(
  req: Request,
  res: Response
) {
  try {
    const userId = getUserId(req);
    const knowledgeBaseId = getRouteParam(req, "id");

    if (
      !isValidObjectId(
        knowledgeBaseId
      )
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Invalid knowledge base ID.",
      });
    }

    const knowledgeBase =
      await KnowledgeBase.findOne({
        _id: knowledgeBaseId,
        ownerId: userId,
      });

    if (!knowledgeBase) {
      return res.status(404).json({
        success: false,
        message:
          "Knowledge base not found.",
      });
    }

    if (!req.file) {
      return res.status(400).json({
        success: false,
        message:
          "Please choose a PDF, DOCX or TXT file.",
      });
    }

    const originalName =
      req.file.originalname.trim();

    const existingCount =
      await KnowledgeDocument.countDocuments({
        knowledgeBaseId,
        ownerId: userId,
      });

    const documentName =
      originalName || `Document ${existingCount + 1}`;

    const knowledgeDocument =
      await KnowledgeDocument.create({
        knowledgeBaseId,
        ownerId: userId,
        name: documentName,
        originalName,
        sourceType:
          "TXT",
        mimeType:
          req.file.mimetype || "",
        sizeBytes:
          req.file.size,
        storagePath: "",
        status:
          "UPLOADING",
        extractedTextLength: 0,
        chunkCount: 0,
        error: "",
      });

    try {
      const result =
        await ingestKnowledgeDocument({
          documentId:
            knowledgeDocument._id.toString(),
          ownerId: userId,
          knowledgeBaseId,
          originalName,
          buffer: req.file.buffer,
        });

      return res.status(201).json({
        success: true,
        message:
          "Document uploaded, extracted and chunked successfully.",
        data: result.document,
        ingestion: {
          extractedTextLength:
            result.extractedTextLength,
          chunkCount:
            result.chunkCount,
        },
      });
    } catch (ingestionError) {
      return res.status(422).json({
        success: false,
        message:
          ingestionError instanceof Error
            ? ingestionError.message
            : "Document ingestion failed.",
        data: await KnowledgeDocument.findById(
          knowledgeDocument._id
        ),
      });
    }
  } catch (error) {
    console.error(
      "Failed to upload knowledge document:",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        "Failed to upload knowledge document.",
    });
  }
}

/* =========================================================
   DELETE DOCUMENT
   ========================================================= */

export async function deleteKnowledgeDocument(
  req: Request,
  res: Response
) {
  try {
    const userId = getUserId(req);
    const knowledgeBaseId = getRouteParam(req, "id");
    const documentId = getRouteParam(req, "documentId");

    if (
      !isValidObjectId(
        knowledgeBaseId
      ) ||
      !isValidObjectId(documentId)
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Invalid knowledge base or document ID.",
      });
    }

    const knowledgeBase =
      await KnowledgeBase.findOne({
        _id: knowledgeBaseId,
        ownerId: userId,
      });

    if (!knowledgeBase) {
      return res.status(404).json({
        success: false,
        message:
          "Knowledge base not found.",
      });
    }

    const document =
      await KnowledgeDocument.findOne({
        _id: documentId,
        knowledgeBaseId,
        ownerId: userId,
      });

    if (!document) {
      return res.status(404).json({
        success: false,
        message:
          "Knowledge document not found.",
      });
    }

    await deleteKnowledgeDocumentData({
      documentId,
      ownerId: userId,
    });

    return res.status(200).json({
      success: true,
      message:
        "Knowledge document deleted successfully.",
    });
  } catch (error) {
    console.error(
      "Failed to delete knowledge document:",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        "Failed to delete knowledge document.",
    });
  }
}
