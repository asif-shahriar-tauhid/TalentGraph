export type ChatRoleMode = "GUEST" | "CANDIDATE" | "RECRUITER" | "ADMIN";

export type ChatLlmProvider = "gemini" | "groq" | "openrouter";

export interface ChatContextPayload {
  jobId?: string;
  candidateId?: string;
  assessmentId?: string;
}

export interface SendChatMessageRequest {
  message: string;
  sessionId?: string;
  currentPath?: string;
  context?: ChatContextPayload;
}

export interface ChatMessageResponseData {
  reply: string;
  suggestedPrompts: string[];
  roleMode: ChatRoleMode;
  provider: ChatLlmProvider;
  model: string;
}

export interface ChatResetResponseData {
  cleared: boolean;
}

export interface ChatStatusResponseData {
  enabled: boolean;
}

export interface ChatUiMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  suggestedPrompts?: string[];
  roleMode?: ChatRoleMode;
}
