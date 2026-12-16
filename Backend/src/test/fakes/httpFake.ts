export type HttpErrorStatus = 401 | 403 | 429 | 502 | (number & {});

export type TerminalFaultSpec =
  | {
      mode: "ok";
      status?: number;
      body: unknown;
      headers?: Record<string, string>;
    }
  | {
      mode: "httpError";
      status: HttpErrorStatus;
      body?: unknown;
      headers?: Record<string, string>;
    }
  | {
      mode: "malformedBody";
      status?: number;
      rawBody?: string;
      contentType?: string;
      headers?: Record<string, string>;
    };

export type FaultSpec =
  | TerminalFaultSpec
  | {
      mode: "timeout";
      delayMs?: number;
      message?: string;
    }
  | {
      mode: "slow";
      delayMs: number;
      then: TerminalFaultSpec;
    };

export interface RecordedFetchRequest {
  url: string;
  method: string;
  headers: Record<string, string>;
  bodyText: string | null;
}

const delayWithAbort = (ms: number, signal?: AbortSignal | null): Promise<void> => {
  if (signal?.aborted) {
    return Promise.reject(
      signal.reason instanceof Error
        ? signal.reason
        : new DOMException("The operation was aborted.", "AbortError"),
    );
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(
        signal?.reason instanceof Error
          ? signal.reason
          : new DOMException("The operation was aborted.", "AbortError"),
      );
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
};

const toResponse = (spec: TerminalFaultSpec): Response => {
  if (spec.mode === "malformedBody") {
    return new Response(spec.rawBody ?? '{"truncated":', {
      status: spec.status ?? 200,
      headers: {
        "Content-Type": spec.contentType ?? "application/json",
        ...(spec.headers ?? {}),
      },
    });
  }

  const status = spec.status ?? (spec.mode === "ok" ? 200 : 500);
  const body =
    spec.body === undefined
      ? spec.mode === "httpError"
        ? { message: `Fake HTTP ${status}` }
        : {}
      : spec.body;

  if (body instanceof Uint8Array || Buffer.isBuffer(body)) {
    return new Response(Buffer.from(body), {
      status,
      headers: {
        "Content-Type": "application/octet-stream",
        ...(spec.headers ?? {}),
      },
    });
  }

  if (typeof body === "string") {
    return new Response(body, {
      status,
      headers: {
        "Content-Type": "text/plain",
        ...(spec.headers ?? {}),
      },
    });
  }

  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...(spec.headers ?? {}),
    },
  });
};

/** Executes a FaultSpec, honoring AbortSignal for timeout and slow responses. */
export const executeFaultSpec = async (
  spec: FaultSpec,
  signal?: AbortSignal | null,
): Promise<Response> => {
  if (spec.mode === "timeout") {
    const waitMs = spec.delayMs ?? 50;
    await delayWithAbort(waitMs, signal);
    throw new DOMException(spec.message ?? "Fake request timed out.", "TimeoutError");
  }

  if (spec.mode === "slow") {
    await delayWithAbort(spec.delayMs, signal);
    return toResponse(spec.then);
  }

  return toResponse(spec);
};

export type ScopedFetchHandler = (
  url: string,
  init?: RequestInit,
) => Promise<Response | null> | Response | null;

let originalFetch: typeof globalThis.fetch | null = null;
const activeHandlers = new Set<ScopedFetchHandler>();

const ensureDispatcherInstalled = () => {
  if (originalFetch !== null) return;
  originalFetch = globalThis.fetch.bind(globalThis);

  globalThis.fetch = (async (
    input: Parameters<typeof globalThis.fetch>[0],
    init?: Parameters<typeof globalThis.fetch>[1],
  ): Promise<Response> => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;

    // Evaluate newest handler first so overrides take precedence cleanly.
    const handlers = Array.from(activeHandlers).reverse();
    for (const handler of handlers) {
      const response = await handler(url, init);
      if (response !== null) {
        return response;
      }
    }

    return originalFetch!(input, init);
  }) as typeof globalThis.fetch;
};

/**
 * Installs a composable globalThis.fetch interceptor. Multiple fakes can stay
 * active at once and restore in any order without leaking or breaking localhost HTTP.
 */
export const installScopedFetchStub = (
  handler: ScopedFetchHandler,
): { restore: () => void } => {
  ensureDispatcherInstalled();
  activeHandlers.add(handler);

  return {
    restore: () => {
      activeHandlers.delete(handler);
      if (activeHandlers.size === 0 && originalFetch !== null) {
        globalThis.fetch = originalFetch;
        originalFetch = null;
      }
    },
  };
};

export const normalizeHeaders = (headers?: HeadersInit): Record<string, string> => {
  const out: Record<string, string> = {};
  if (!headers) return out;
  if (headers instanceof Headers) {
    headers.forEach((v, k) => {
      out[k.toLowerCase()] = v;
    });
    return out;
  }
  if (Array.isArray(headers)) {
    for (const [k, v] of headers) {
      out[k.toLowerCase()] = v;
    }
    return out;
  }
  for (const [k, v] of Object.entries(headers)) {
    if (v !== undefined) {
      out[k.toLowerCase()] = String(v);
    }
  }
  return out;
};
