import { Request, Response } from "express";
import Tool from "../models/Tool";

export const createTool = async (
  req: Request,
  res: Response
) => {
  try {
    const {
      name,
      description,
      type,
      endpoint,
      method,
      requiresApproval,
      riskLevel,
    } = req.body;

    if (!name) {
      return res.status(400).json({
        success: false,
        message: "Tool name is required",
      });
    }

    const tool = await Tool.create({
      name,
      description,
      type,
      endpoint,
      method,
      requiresApproval,
      riskLevel,
    });

    return res.status(201).json({
      success: true,
      message: "Tool created successfully",
      data: tool,
    });
  } catch (error) {
    console.error("Create tool error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to create tool",
    });
  }
};

export const listTools = async (
  _req: Request,
  res: Response
) => {
  try {
    const tools = await Tool.find().sort({
      createdAt: -1,
    });

    return res.status(200).json({
      success: true,
      data: tools,
    });
  } catch (error) {
    console.error("List tools error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load tools",
    });
  }
};

export const getTool = async (
  req: Request,
  res: Response
) => {
  try {
    const tool = await Tool.findById(req.params.id);

    if (!tool) {
      return res.status(404).json({
        success: false,
        message: "Tool not found",
      });
    }

    return res.status(200).json({
      success: true,
      data: tool,
    });
  } catch (error) {
    console.error("Get tool error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load tool",
    });
  }
};

export const updateTool = async (
  req: Request,
  res: Response
) => {
  try {
    const tool = await Tool.findByIdAndUpdate(
      req.params.id,
      req.body,
      {
        new: true,
        runValidators: true,
      }
    );

    if (!tool) {
      return res.status(404).json({
        success: false,
        message: "Tool not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Tool updated successfully",
      data: tool,
    });
  } catch (error) {
    console.error("Update tool error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to update tool",
    });
  }
};

export const deleteTool = async (
  req: Request,
  res: Response
) => {
  try {
    const tool = await Tool.findByIdAndDelete(
      req.params.id
    );

    if (!tool) {
      return res.status(404).json({
        success: false,
        message: "Tool not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Tool deleted successfully",
    });
  } catch (error) {
    console.error("Delete tool error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to delete tool",
    });
  }
};