"use client";

import {
  AlertCircle,
  Loader2,
  MessageSquare,
  RotateCcw,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import { usePathname } from "next/navigation";
import {
  type FormEvent,
  type KeyboardEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { getChatStatus, resetChatHistory, sendChatMessage } from "@/api/chat.api";
import { SafeChatMessage } from "@/components/chat/SafeChatMessage";
import { decodeJwtPayload, getClientAuthToken } from "@/lib/authUtils";
import {
  extractChatRouteContext,
  getInitialQuickPromptGroups,
  isValidUuid,
  shouldHideChatbot,
} from "@/lib/chatContext";
import { useAuth } from "@/providers/authProvider";
import type { ChatUiMessage } from "@/types/chat.types";

const GUEST_SESSION_STORAGE_KEY = "tg_chat_guest_sid";
const MAX_MESSAGE_CHARS = 1000;
const CHAR_COUNTER_THRESHOLD = 800;
const WAKEUP_NOTE_DELAY_MS = 4000;
const CONTROL_CHAR_REGEX = /[\r\n\t]/g;

interface ChatErrorState {
  message: string;
  retryPrompt?: string;
}

interface ChatThreadState {
  ownerKey: string;
  messages: ChatUiMessage[];
  suggestedPrompts: string[];
  error: ChatErrorState | null;
}

function generateUuidV4(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.getRandomValues === "function"
  ) {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0"));
    return `${hex.slice(0, 4).join("")}-${hex.slice(4, 6).join("")}-${hex.slice(6, 8).join("")}-${hex.slice(8, 10).join("")}-${hex.slice(10, 16).join("")}`;
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => {
    const rand = Math.floor(Math.random() * 16);
    const value = char === "x" ? rand : (rand & 0x3) | 0x8;
    return value.toString(16);
  });
}

function subscribeAuthToken(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handleVisibility = () => onStoreChange();
  window.addEventListener("focus", onStoreChange);
  document.addEventListener("visibilitychange", handleVisibility);
  return () => {
    window.removeEventListener("focus", onStoreChange);
    document.removeEventListener("visibilitychange", handleVisibility);
  };
}

function getAuthTokenSnapshot(): string {
  return getClientAuthToken() ?? "";
}

function getAuthTokenServerSnapshot(): string {
  return "";
}

function getRolePillLabel(role?: string | null): string | null {
  const normalized = role?.trim().toUpperCase();
  switch (normalized) {
    case "CANDIDATE":
      return "Candidate";
    case "RECRUITER":
    case "SUB_RECRUITER":
      return "Recruiter";
    case "ADMIN":
    case "SYSTEM_ADMIN":
      return "Admin";
    default:
      return null;
  }
}

function sanitizeCurrentPath(pathname?: string | null): string | undefined {
  if (!pathname) return undefined;
  const cleaned = pathname.replace(CONTROL_CHAR_REGEX, "").trim();
  if (!cleaned.startsWith("/")) return undefined;
  return cleaned.slice(0, 200);
}

function extractHttpStatus(error: unknown): number | undefined {
  if (!error || typeof error !== "object") return undefined;
  const candidate = error as {
    status?: number;
    statusCode?: number;
    response?: { status?: number };
    data?: { statusCode?: number };
  };
  return (
    candidate.status ??
    candidate.statusCode ??
    candidate.response?.status ??
    candidate.data?.statusCode
  );
}

function extractServerMessage(error: unknown): string | undefined {
  if (!error || typeof error !== "object") return undefined;
  const candidate = error as {
    data?: { message?: unknown };
    message?: unknown;
  };
  if (typeof candidate.data?.message === "string" && candidate.data.message.trim()) {
    return candidate.data.message.trim();
  }
  return undefined;
}

function mapChatErrorMessage(error: unknown): string {
  const status = extractHttpStatus(error);
  const serverMessage = extractServerMessage(error);

  if (status === 429) {
    return (
      serverMessage ||
      "You've reached the assistant message limit. Please wait a moment and try again."
    );
  }
  if (status === 403) {
    return (
      serverMessage ||
      "TalentGraph Assistant is paused during an active proctored assessment."
    );
  }
  if (status === 503) {
    return (
      serverMessage ||
      "TalentGraph Assistant is temporarily unavailable. Please try again shortly."
    );
  }
  if (typeof status === "number" && status >= 400) {
    return (
      serverMessage || "Could not get a reply right now. Please try again."
    );
  }
  return "Connection issue while reaching the assistant. Please check your network and retry.";
}

export function TalentGraphChatbot() {
  const pathname = usePathname();
  const { user: authUser } = useAuth();
  const envDisabled = process.env.NEXT_PUBLIC_CHATBOT_ENABLED === "false";
  const hiddenByRoute = shouldHideChatbot(pathname);

  const rawToken = useSyncExternalStore(
    subscribeAuthToken,
    getAuthTokenSnapshot,
    getAuthTokenServerSnapshot,
  );
  const jwtPayload = useMemo(
    () => (rawToken ? decodeJwtPayload(rawToken) : null),
    [rawToken],
  );

  const currentUserId = jwtPayload?.userId ?? authUser?.id ?? null;
  const currentRole = jwtPayload?.role ?? authUser?.role ?? null;
  const ownerKey = currentUserId ?? "guest";
  const rolePillLabel = getRolePillLabel(currentRole);

  const [serverDisabled, setServerDisabled] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [showWakeupNote, setShowWakeupNote] = useState(false);
  const [thread, setThread] = useState<ChatThreadState>(() => ({
    ownerKey: "guest",
    messages: [],
    suggestedPrompts: [],
    error: null,
  }));

  const statusCheckedRef = useRef(false);
  const guestSessionRef = useRef<string | null>(null);
  const activeOwnerKeyRef = useRef(ownerKey);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    activeOwnerKeyRef.current = ownerKey;
  }, [ownerKey]);

  const isVisible = !envDisabled && !hiddenByRoute && !serverDisabled;

  useEffect(() => {
    if (envDisabled || hiddenByRoute || statusCheckedRef.current) return;
    statusCheckedRef.current = true;
    let active = true;

    getChatStatus()
      .then((res) => {
        if (active && res?.data?.enabled === false) {
          setServerDisabled(true);
        }
      })
      .catch(() => {
        // Keep launcher visible on transient network or cold-start errors.
      });

    return () => {
      active = false;
    };
  }, [envDisabled, hiddenByRoute]);

  const visibleMessages = useMemo(
    () => (thread.ownerKey === ownerKey ? thread.messages : []),
    [thread, ownerKey],
  );
  const visibleSuggestedPrompts = useMemo(
    () => (thread.ownerKey === ownerKey ? thread.suggestedPrompts : []),
    [thread, ownerKey],
  );
  const visibleError = thread.ownerKey === ownerKey ? thread.error : null;

  const initialPromptGroups = useMemo(
    () => getInitialQuickPromptGroups(currentRole, pathname),
    [currentRole, pathname],
  );

  const getOrCreateGuestSessionId = useCallback((): string => {
    if (typeof window !== "undefined") {
      try {
        const stored = window.sessionStorage.getItem(GUEST_SESSION_STORAGE_KEY);
        if (stored && isValidUuid(stored)) {
          guestSessionRef.current = stored;
          return stored;
        }
        const nextId = generateUuidV4();
        window.sessionStorage.setItem(GUEST_SESSION_STORAGE_KEY, nextId);
        guestSessionRef.current = nextId;
        return nextId;
      } catch {
        // Fall back to in-memory UUID if sessionStorage is unavailable.
      }
    }
    if (!guestSessionRef.current || !isValidUuid(guestSessionRef.current)) {
      guestSessionRef.current = generateUuidV4();
    }
    return guestSessionRef.current;
  }, []);

  useEffect(() => {
    if (!isSending) return;
    const timerId = window.setTimeout(() => {
      setShowWakeupNote(true);
    }, WAKEUP_NOTE_DELAY_MS);
    return () => window.clearTimeout(timerId);
  }, [isSending]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [isOpen, visibleMessages.length, isSending, visibleError]);

  useEffect(() => {
    if (!isOpen) return;
    const frameId = window.requestAnimationFrame(() => {
      textareaRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [isOpen]);

  const sendPrompt = useCallback(
    async (rawPrompt: string) => {
      const trimmed = rawPrompt.trim();
      if (!trimmed || trimmed.length > MAX_MESSAGE_CHARS || isSending) return;

      const requestOwnerKey = ownerKey;
      const isGuest = !currentUserId;
      const guestSessionId = isGuest ? getOrCreateGuestSessionId() : undefined;
      const safePath = sanitizeCurrentPath(pathname);
      const routeContext = extractChatRouteContext(pathname);
      const hasContext = Object.keys(routeContext).length > 0;

      const userMessage: ChatUiMessage = {
        id: `u-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        role: "user",
        content: trimmed,
        createdAt: new Date().toISOString(),
      };

      setInput("");
      setShowWakeupNote(false);
      setIsSending(true);
      setThread((prev) => ({
        ownerKey: requestOwnerKey,
        messages:
          prev.ownerKey === requestOwnerKey
            ? [...prev.messages, userMessage]
            : [userMessage],
        suggestedPrompts: [],
        error: null,
      }));

      try {
        const res = await sendChatMessage({
          message: trimmed,
          ...(guestSessionId ? { sessionId: guestSessionId } : {}),
          ...(safePath ? { currentPath: safePath } : {}),
          ...(hasContext ? { context: routeContext } : {}),
        });

        if (activeOwnerKeyRef.current !== requestOwnerKey) return;

        const data = res?.data;
        if (!data?.reply) {
          throw new Error("Empty assistant response.");
        }

        const assistantMessage: ChatUiMessage = {
          id: `a-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          role: "assistant",
          content: data.reply,
          createdAt: new Date().toISOString(),
          suggestedPrompts: data.suggestedPrompts,
          roleMode: data.roleMode,
        };

        setThread((prev) => ({
          ownerKey: requestOwnerKey,
          messages:
            prev.ownerKey === requestOwnerKey
              ? [...prev.messages, assistantMessage]
              : [userMessage, assistantMessage],
          suggestedPrompts: Array.isArray(data.suggestedPrompts)
            ? data.suggestedPrompts.slice(0, 3)
            : [],
          error: null,
        }));
      } catch (error) {
        if (activeOwnerKeyRef.current !== requestOwnerKey) return;
        setInput(trimmed);
        setThread((prev) => ({
          ownerKey: requestOwnerKey,
          messages: prev.ownerKey === requestOwnerKey ? prev.messages : [],
          suggestedPrompts: [],
          error: {
            message: mapChatErrorMessage(error),
            retryPrompt: trimmed,
          },
        }));
      } finally {
        if (activeOwnerKeyRef.current === requestOwnerKey) {
          setIsSending(false);
          setShowWakeupNote(false);
        }
      }
    },
    [currentUserId, getOrCreateGuestSessionId, isSending, ownerKey, pathname],
  );

  const handleReset = useCallback(async () => {
    if (isResetting || isSending) return;
    const requestOwnerKey = ownerKey;
    const guestSessionId = !currentUserId
      ? getOrCreateGuestSessionId()
      : undefined;

    setIsResetting(true);
    try {
      await resetChatHistory(guestSessionId);
    } catch {
      // Always clear local view even if server reset fails transiently.
    } finally {
      if (activeOwnerKeyRef.current === requestOwnerKey) {
        setThread({
          ownerKey: requestOwnerKey,
          messages: [],
          suggestedPrompts: [],
          error: null,
        });
        setInput("");
        setIsResetting(false);
        textareaRef.current?.focus();
      } else {
        setIsResetting(false);
      }
    }
  }, [currentUserId, getOrCreateGuestSessionId, isResetting, isSending, ownerKey]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void sendPrompt(input);
  };

  const handleTextareaKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      if (event.nativeEvent.isComposing) return;
      event.preventDefault();
      void sendPrompt(input);
    }
  };

  const handleRetry = () => {
    const promptToRetry = visibleError?.retryPrompt ?? input;
    if (!promptToRetry.trim()) return;
    void sendPrompt(promptToRetry);
  };

  if (!isVisible) {
    return null;
  }

  const trimmedLength = input.trim().length;
  const canSend =
    trimmedLength > 0 && input.length <= MAX_MESSAGE_CHARS && !isSending;

  return (
    <div className="tg-modern-portal">
      {!isOpen ? (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          aria-label="Open TalentGraph Assistant"
          aria-expanded={false}
          className="fixed bottom-5 right-5 z-40 inline-flex h-12 w-12 items-center justify-center rounded-full border border-primary/40 bg-primary text-primary-foreground shadow-lg transition-transform hover:scale-105 hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background cursor-pointer sm:h-13 sm:w-auto sm:gap-2 sm:px-4"
        >
          <MessageSquare aria-hidden="true" className="h-5 w-5 shrink-0" />
          <span className="hidden text-sm font-semibold sm:inline">
            Assistant
          </span>
        </button>
      ) : (
        <section
          role="dialog"
          aria-label="TalentGraph Assistant"
          aria-modal="false"
          className="fixed inset-x-3 bottom-3 z-40 flex h-[75vh] max-h-[600px] flex-col overflow-hidden rounded-2xl border border-border bg-card text-foreground shadow-2xl sm:inset-x-auto sm:bottom-5 sm:right-5 sm:h-[540px] sm:w-[380px] sm:max-h-[calc(100vh-5rem)]"
        >
          <header className="flex shrink-0 items-center justify-between gap-2 border-b border-border bg-card px-4 py-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
                <Sparkles aria-hidden="true" className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="truncate text-sm font-semibold leading-tight text-foreground">
                    TalentGraph Assistant
                  </h2>
                  {rolePillLabel ? (
                    <span className="shrink-0 rounded-full border border-border bg-muted px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                      {rolePillLabel}
                    </span>
                  ) : null}
                </div>
                <p className="truncate text-[11px] text-muted-foreground">
                  English · বাংলা · Banglish
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => void handleReset()}
                disabled={isResetting || isSending}
                aria-label="Reset conversation"
                title="Reset conversation"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 cursor-pointer"
              >
                {isResetting ? (
                  <Loader2
                    aria-hidden="true"
                    className="h-4 w-4 animate-spin"
                  />
                ) : (
                  <RotateCcw aria-hidden="true" className="h-4 w-4" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Close TalentGraph Assistant"
                title="Close"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
              >
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>
          </header>

          <div
            className="flex-1 overflow-y-auto bg-background px-4 py-3.5"
            aria-live="polite"
            aria-atomic="false"
          >
            {visibleMessages.length === 0 ? (
              <div className="flex flex-col gap-3.5">
                <div className="space-y-1.5 rounded-xl border border-border bg-card p-3">
                  <p className="text-sm font-medium text-foreground">
                    How can I help with TalentGraph?
                  </p>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Ask in English, বাংলা, or Banglish about SkillGraph 75/25
                    scores, GitHub sync, ATS CV Builder, site navigation, jobs,
                    assessments, or bKash plans.
                  </p>
                </div>

                {initialPromptGroups.onThisPage.length > 0 ? (
                  <>
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                        Essential for new users
                      </p>
                      <div className="flex flex-col gap-1.5">
                        {initialPromptGroups.essentials.map((prompt) => (
                          <button
                            key={prompt}
                            type="button"
                            disabled={isSending}
                            onClick={() => void sendPrompt(prompt)}
                            className="w-full rounded-xl border border-border bg-card px-3 py-2 text-left text-xs leading-snug text-foreground transition-colors hover:border-primary/50 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 cursor-pointer"
                          >
                            {prompt}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                        On this page
                      </p>
                      <div className="flex flex-col gap-1.5">
                        {initialPromptGroups.onThisPage.map((prompt) => (
                          <button
                            key={prompt}
                            type="button"
                            disabled={isSending}
                            onClick={() => void sendPrompt(prompt)}
                            className="w-full rounded-xl border border-border bg-card px-3 py-2 text-left text-xs leading-snug text-foreground transition-colors hover:border-primary/50 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 cursor-pointer"
                          >
                            {prompt}
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                      Suggested questions
                    </p>
                    <div className="flex flex-col gap-1.5">
                      {initialPromptGroups.essentials.map((prompt) => (
                        <button
                          key={prompt}
                          type="button"
                          disabled={isSending}
                          onClick={() => void sendPrompt(prompt)}
                          className="w-full rounded-xl border border-border bg-card px-3 py-2 text-left text-xs leading-snug text-foreground transition-colors hover:border-primary/50 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 cursor-pointer"
                        >
                          {prompt}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {visibleMessages.map((msg) => {
                  const isUser = msg.role === "user";
                  return (
                    <div
                      key={msg.id}
                      className={`flex ${isUser ? "justify-end" : "justify-start"}`}
                    >
                      <div
                        className={
                          isUser
                            ? "max-w-[85%] rounded-2xl rounded-br-sm bg-primary px-3.5 py-2.5 text-primary-foreground shadow-sm"
                            : "max-w-[90%] rounded-2xl rounded-bl-sm border border-border bg-card px-3.5 py-2.5 text-foreground shadow-sm"
                        }
                      >
                        <SafeChatMessage
                          content={msg.content}
                          tone={isUser ? "user" : "assistant"}
                        />
                      </div>
                    </div>
                  );
                })}

                {isSending ? (
                  <div className="flex flex-col items-start gap-1.5">
                    <div
                      className="inline-flex items-center gap-1.5 rounded-2xl rounded-bl-sm border border-border bg-card px-3.5 py-2.5 text-muted-foreground"
                      role="status"
                      aria-label="Assistant is thinking"
                    >
                      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-primary [animation-delay:-0.2s]" />
                      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-primary [animation-delay:-0.1s]" />
                      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-primary" />
                    </div>
                    {showWakeupNote ? (
                      <p className="px-1 text-[11px] text-muted-foreground">
                        Waking up assistant, please wait a moment...
                      </p>
                    ) : null}
                  </div>
                ) : null}

                {visibleError ? (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-xs text-destructive"
                  >
                    <AlertCircle
                      aria-hidden="true"
                      className="mt-0.5 h-4 w-4 shrink-0"
                    />
                    <div className="min-w-0 flex-1 space-y-2">
                      <p className="leading-relaxed break-words">
                        {visibleError.message}
                      </p>
                      {visibleError.retryPrompt ? (
                        <button
                          type="button"
                          onClick={handleRetry}
                          disabled={isSending}
                          className="inline-flex items-center gap-1.5 rounded-md border border-destructive/40 bg-background px-2.5 py-1 text-[11px] font-medium text-destructive transition-colors hover:bg-destructive/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 cursor-pointer"
                        >
                          <RotateCcw aria-hidden="true" className="h-3 w-3" />
                          Retry
                        </button>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                {!isSending && visibleSuggestedPrompts.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {visibleSuggestedPrompts.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => void sendPrompt(prompt)}
                        className="rounded-full border border-border bg-card px-2.5 py-1 text-left text-[11px] leading-snug text-muted-foreground transition-colors hover:border-primary/50 hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          <form
            onSubmit={handleSubmit}
            className="shrink-0 border-t border-border bg-card px-3 pt-2.5 pb-2"
          >
            <div className="flex items-end gap-2">
              <textarea
                ref={textareaRef}
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={handleTextareaKeyDown}
                maxLength={MAX_MESSAGE_CHARS}
                rows={1}
                placeholder="Ask anything in EN / বাংলা / Banglish..."
                aria-label="Message TalentGraph Assistant"
                className="max-h-24 min-h-[40px] flex-1 resize-none rounded-xl border border-input bg-background px-3 py-2 text-[13.5px] leading-snug text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              <button
                type="submit"
                disabled={!canSend}
                aria-label="Send message"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
              >
                {isSending ? (
                  <Loader2
                    aria-hidden="true"
                    className="h-4 w-4 animate-spin"
                  />
                ) : (
                  <Send aria-hidden="true" className="h-4 w-4" />
                )}
              </button>
            </div>

            <div className="mt-1.5 flex items-center justify-between gap-2 px-0.5 text-[10px] leading-tight text-muted-foreground">
              <span className="truncate">
                AI-assisted · Verify scores &amp; links on-page · EN / বাংলা /
                Banglish
              </span>
              {input.length > CHAR_COUNTER_THRESHOLD ? (
                <span
                  className={
                    input.length >= MAX_MESSAGE_CHARS
                      ? "shrink-0 font-medium text-destructive"
                      : "shrink-0 font-medium text-muted-foreground"
                  }
                >
                  {input.length}/{MAX_MESSAGE_CHARS}
                </span>
              ) : null}
            </div>
          </form>
        </section>
      )}
    </div>
  );
}
