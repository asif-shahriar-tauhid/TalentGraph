import apiClient, { attemptTokenRefresh } from "@/lib/apiClient";
import { decodeJwtPayload, getClientAuthToken } from "@/lib/authUtils";
import type {
  ApiResponse,
  ChatMessageResponseData,
  ChatResetResponseData,
  ChatStatusResponseData,
  SendChatMessageRequest,
} from "@/types";

const TOKEN_REFRESH_BUFFER_SECONDS = 30;

async function ensureFreshAuthToken(): Promise<void> {
  if (typeof window === "undefined") return;
  const token = getClientAuthToken();
  if (!token) return;

  const exp = decodeJwtPayload(token)?.exp;
  const nowSeconds = Math.floor(Date.now() / 1000);
  if (typeof exp === "number" && exp <= nowSeconds + TOKEN_REFRESH_BUFFER_SECONDS) {
    await attemptTokenRefresh();
  }
}

export const getChatStatus = async (): Promise<
  ApiResponse<ChatStatusResponseData>
> => {
  return apiClient("/chat/status", {
    method: "GET",
  });
};

export const sendChatMessage = async (
  payload: SendChatMessageRequest,
): Promise<ApiResponse<ChatMessageResponseData>> => {
  await ensureFreshAuthToken();
  return apiClient("/chat", {
    method: "POST",
    body: payload,
  });
};

export const resetChatHistory = async (
  sessionId?: string,
): Promise<ApiResponse<ChatResetResponseData>> => {
  await ensureFreshAuthToken();
  return apiClient("/chat/reset", {
    method: "POST",
    body: sessionId ? { sessionId } : {},
  });
};
