import type { Request, Response } from "express";
import httpStatus from "http-status";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import { ChatService } from "./chat.service";

const getStatus = catchAsync(async (_req: Request, res: Response) => {
  const result = ChatService.getStatus();

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Chat status retrieved successfully.",
    data: result,
  });
});

const sendMessage = catchAsync(async (req: Request, res: Response) => {
  const result = await ChatService.sendMessage({
    user: req.user,
    clientIp: req.ip ?? "",
    input: req.body,
  });

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Reply generated successfully.",
    data: result,
  });
});

const resetHistory = catchAsync(async (req: Request, res: Response) => {
  const result = await ChatService.resetHistory({
    user: req.user,
    sessionId: req.body?.sessionId,
  });

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Chat history cleared successfully.",
    data: result,
  });
});

export const ChatController = {
  getStatus,
  sendMessage,
  resetHistory,
};
