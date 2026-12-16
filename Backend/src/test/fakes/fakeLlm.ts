import {
  executeFaultSpec,
  installScopedFetchStub,
  normalizeHeaders,
  type FaultSpec,
  type RecordedFetchRequest,
} from "./httpFake";

export type LlmProviderName = "gemini" | "openrouter" | "groq";

const detectProvider = (hostname: string): LlmProviderName | null => {
  const host = hostname.toLowerCase();
  if (host === "generativelanguage.googleapis.com") return "gemini";
  if (host === "openrouter.ai") return "openrouter";
  if (host === "api.groq.com") return "groq";
  return null;
};

const wrapStructuredBody = (provider: LlmProviderName, payload: unknown): unknown => {
  const text = typeof payload === "string" ? payload : JSON.stringify(payload);
  if (provider === "gemini") {
    return { candidates: [{ content: { parts: [{ text }] } }] };
  }
  return { choices: [{ message: { content: text } }] };
};

/**
 * Fault-injecting fake for Gemini, OpenRouter, and Groq HTTP endpoints used by LlmAdapter.
 */
export class FakeLlm {
  readonly requests: Array<RecordedFetchRequest & { provider: LlmProviderName }> = [];
  private readonly faultQueue: FaultSpec[] = [];
  private readonly providerFaults = new Map<LlmProviderName, FaultSpec>();
  private structuredPayload: unknown = {
    summary: "Fake LLM structured response",
    skills: [],
    winner: "TIE",
    candidateAScore: 50,
    candidateBScore: 50,
    dimensions: [],
    evidenceRefs: [],
  };

  setStructuredResponse(payload: unknown): void {
    this.structuredPayload = payload;
  }

  setProviderFault(provider: LlmProviderName, spec: FaultSpec): void {
    this.providerFaults.set(provider, spec);
  }

  clearProviderFault(provider: LlmProviderName): void {
    this.providerFaults.delete(provider);
  }

  enqueueFault(spec: FaultSpec): void {
    this.faultQueue.push(spec);
  }

  reset(): void {
    this.requests.length = 0;
    this.faultQueue.length = 0;
    this.providerFaults.clear();
  }

  install(): { restore: () => void } {
    return installScopedFetchStub((url, init) => {
      let parsed: URL;
      try {
        parsed = new URL(url);
      } catch {
        return null;
      }
      const provider = detectProvider(parsed.hostname);
      if (!provider) return null;

      return this.handleRequest(provider, parsed, init);
    });
  }

  private async handleRequest(
    provider: LlmProviderName,
    parsed: URL,
    init?: RequestInit,
  ): Promise<Response> {
    const method = (init?.method ?? "POST").toUpperCase();
    this.requests.push({
      provider,
      url: parsed.toString(),
      method,
      headers: normalizeHeaders(init?.headers),
      bodyText: typeof init?.body === "string" ? init.body : null,
    });

    const queued = this.faultQueue.shift();
    if (queued) {
      return executeFaultSpec(queued, init?.signal);
    }

    const providerFault = this.providerFaults.get(provider);
    if (providerFault) {
      if (providerFault.mode === "ok") {
        return executeFaultSpec(
          {
            ...providerFault,
            body: wrapStructuredBody(provider, providerFault.body),
          },
          init?.signal,
        );
      }
      if (providerFault.mode === "slow" && providerFault.then.mode === "ok") {
        return executeFaultSpec(
          {
            mode: "slow",
            delayMs: providerFault.delayMs,
            then: {
              ...providerFault.then,
              body: wrapStructuredBody(provider, providerFault.then.body),
            },
          },
          init?.signal,
        );
      }
      return executeFaultSpec(providerFault, init?.signal);
    }

    return executeFaultSpec(
      {
        mode: "ok",
        status: 200,
        body: wrapStructuredBody(provider, this.structuredPayload),
      },
      init?.signal,
    );
  }
}
