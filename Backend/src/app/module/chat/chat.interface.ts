import type { generateChatText, LlmProviderName } from "../../lib/llmAdapter";

export type ChatRoleMode = "GUEST" | "CANDIDATE" | "RECRUITER" | "ADMIN";

export type ChatContextInput = {
  jobId?: string;
  candidateId?: string;
  assessmentId?: string;
};

export type ChatUser = {
  userId: string;
  email: string;
  name: string;
  role: string;
};

export type ChatRequestInput = {
  message: string;
  sessionId?: string;
  currentPath?: string;
  context?: ChatContextInput;
};

export type ChatResetInput = {
  sessionId?: string;
};

export type ChatResponseData = {
  reply: string;
  suggestedPrompts: string[];
  roleMode: ChatRoleMode;
  provider: LlmProviderName;
  model: string;
};

export type ChatStatusData = {
  enabled: boolean;
};

export type ChatContextBuilderArgs = {
  prisma?: ChatPrismaClient;
  user?: ChatUser;
  roleMode?: ChatRoleMode;
  currentPath?: string;
  context?: ChatContextInput;
};

export type ChatContextBuilder = (
  args: ChatContextBuilderArgs,
) => Promise<string | null | undefined>;

export interface ChatPrismaClient {
  assessmentAttempt: {
    findFirst: (args: {
      where: Record<string, unknown>;
      select?: Record<string, unknown>;
    }) => Promise<Record<string, unknown> | null>;
  };
  job?: {
    findFirst: (args: Record<string, unknown>) => Promise<Record<string, unknown> | null>;
    count: (args: Record<string, unknown>) => Promise<number>;
  };
  candidateProfile?: {
    findUnique: (args: Record<string, unknown>) => Promise<Record<string, unknown> | null>;
  };
  candidateSkill?: {
    findMany: (args: Record<string, unknown>) => Promise<Array<Record<string, unknown>>>;
  };
  recruiterProfile?: {
    findUnique: (args: Record<string, unknown>) => Promise<Record<string, unknown> | null>;
  };
  application?: {
    findFirst: (args: Record<string, unknown>) => Promise<Record<string, unknown> | null>;
  };
  candidateComparison?: {
    findMany: (args: Record<string, unknown>) => Promise<Array<Record<string, unknown>>>;
  };
  assessmentTemplate?: {
    findFirst: (args: Record<string, unknown>) => Promise<Record<string, unknown> | null>;
  };
}

export interface ChatRedisClient {
  isReady?: boolean;
  isOpen?: boolean;
  get: (key: string) => Promise<string | null>;
  set: (key: string, value: string, options?: { EX?: number }) => Promise<unknown>;
  del: (key: string) => Promise<unknown>;
  incr: (key: string) => Promise<number>;
  expire: (key: string, seconds: number) => Promise<unknown>;
}

export interface ChatServiceConfig {
  chatbot_enabled: boolean;
}

export interface ChatServiceDeps {
  prisma?: ChatPrismaClient;
  redis?: ChatRedisClient;
  generateChatText?: typeof generateChatText;
  config?: ChatServiceConfig;
  nowMs?: () => number;
  contextBuilder?: ChatContextBuilder;
}
