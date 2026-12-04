import { NextFunction, Request, Response } from "express";
import multer from "multer";

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;

const ALLOWED_EXTENSIONS = new Set([
  ".pdf",
  ".docx",
  ".txt",
]);

const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
  "application/octet-stream",
]);

const storage = multer.memoryStorage();

const upload = multer({
  storage,
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, callback) => {
    const extension = getExtension(file.originalname);

    if (!ALLOWED_EXTENSIONS.has(extension)) {
      return callback(
        new Error("Only PDF, DOCX and TXT files are supported.")
      );
    }

    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      return callback(
        new Error(
          "Unsupported file type. Upload a valid PDF, DOCX or TXT document."
        )
      );
    }

    callback(null, true);
  },
});

function getExtension(fileName: string): string {
  const lastDot = fileName.lastIndexOf(".");

  if (lastDot === -1) {
    return "";
  }

  return fileName.slice(lastDot).toLowerCase();
}

export const uploadKnowledgeFile = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  upload.single("file")(req, res, (error: unknown) => {
    if (!error) {
      return next();
    }

    if (error instanceof multer.MulterError) {
      if (error.code === "LIMIT_FILE_SIZE") {
        return res.status(400).json({
          success: false,
          message: "File is too large. Maximum size is 10 MB.",
        });
      }

      return res.status(400).json({
        success: false,
        message: `Upload failed: ${error.message}`,
      });
    }

    const message =
      error instanceof Error
        ? error.message
        : "File upload failed.";

    return res.status(400).json({
      success: false,
      message,
    });
  });
};

export function getFileExtension(fileName: string): string {
  return getExtension(fileName);
}

export const KNOWLEDGE_UPLOAD_MAX_SIZE_MB = 10;
