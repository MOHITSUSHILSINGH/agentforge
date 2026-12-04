import { Router } from "express";

import { authenticate } from "../middleware/auth.middleware";

import {
  listKnowledgeBases,
  createKnowledgeBase,
  getKnowledgeBase,
  updateKnowledgeBase,
  deleteKnowledgeBase,
  listKnowledgeDocuments,
  uploadKnowledgeDocument,
  deleteKnowledgeDocument,
} from "../controllers/KnowledgeController";

import {
  searchKnowledgeBaseController,
} from "../controllers/knowledgeSearchController";

import {
  uploadKnowledgeFile,
} from "../middleware/knowledgeUpload";

const router = Router();

router.get(
  "/",
  authenticate,
  listKnowledgeBases
);

router.post(
  "/",
  authenticate,
  createKnowledgeBase
);

router.get(
  "/:id",
  authenticate,
  getKnowledgeBase
);

router.put(
  "/:id",
  authenticate,
  updateKnowledgeBase
);

router.delete(
  "/:id",
  authenticate,
  deleteKnowledgeBase
);

router.get(
  "/:id/documents",
  authenticate,
  listKnowledgeDocuments
);

router.post(
  "/:id/documents",
  authenticate,
  uploadKnowledgeFile,
  uploadKnowledgeDocument
);

router.delete(
  "/:id/documents/:documentId",
  authenticate,
  deleteKnowledgeDocument
);

/**
 * Semantic Knowledge Base search.
 *
 * POST /api/knowledge-bases/:id/search
 */
router.post(
  "/:id/search",
  authenticate,
  searchKnowledgeBaseController
);

export default router;
