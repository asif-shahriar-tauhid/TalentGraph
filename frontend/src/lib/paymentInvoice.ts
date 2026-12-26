const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-

export function buildFallbackInvoiceFilename(paymentId: string): string {
  const shortId =
    paymentId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 12) || "payment";
  return `talentgraph-receipt-${shortId}.pdf`;
}

function sanitizeInvoiceHeaderFilename(raw: string): string | null {
  const withoutControls = raw.replace(/[\r\n\0-\x1f\x7f]+/g, "");
  const withoutPath = withoutControls.split(/[\\/]/).pop() ?? "";
  const cleaned = withoutPath
    .replace(/\.\.+/g, "_")
    .replace(/\.pdf$/i, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/^[_.-]+|[_.-]+$/g, "")
    .slice(0, 80);
  if (!cleaned) return null;
  return `${cleaned}.pdf`;
}

export function parseInvoiceFilename(
  header: string | null | undefined,
  paymentId: string,
): string {
  const fallback = buildFallbackInvoiceFilename(paymentId);
  if (typeof header !== "string" || !header.trim()) {
    return fallback;
  }

  const extMatch = header.match(
    /(?:^|;\s*)filename\*\s*=\s*(?:"([^"]*)"|([^;]+))/i,
  );
  if (extMatch) {
    const rawValue = (extMatch[1] ?? extMatch[2] ?? "").trim();
    const parts = rawValue.split("'");
    const encodedName = parts.length >= 3 ? parts.slice(2).join("'") : rawValue;
    let decoded = encodedName;
    try {
      decoded = decodeURIComponent(encodedName);
    } catch {
      // Preserve raw value if percent-encoding is malformed.
    }
    const sanitized = sanitizeInvoiceHeaderFilename(decoded);
    if (sanitized) return sanitized;
  }

  const quotedMatch = header.match(
    /(?:^|;\s*)filename\s*=\s*"((?:\\.|[^"\\])*)"/i,
  );
  if (quotedMatch?.[1] !== undefined) {
    const unescaped = quotedMatch[1].replace(/\\(.)/g, "$1");
    const sanitized = sanitizeInvoiceHeaderFilename(unescaped);
    if (sanitized) return sanitized;
  } else {
    const unquotedMatch = header.match(/(?:^|;\s*)filename\s*=\s*([^;\s]+)/i);
    if (unquotedMatch?.[1]) {
      const sanitized = sanitizeInvoiceHeaderFilename(unquotedMatch[1]);
      if (sanitized) return sanitized;
    }
  }

  return fallback;
}

export function isValidPdfBytes(bytes: Uint8Array): boolean {
  if (bytes.length < PDF_MAGIC.length) return false;
  for (let i = 0; i < PDF_MAGIC.length; i += 1) {
    if (bytes[i] !== PDF_MAGIC[i]) return false;
  }
  return true;
}

function defaultStatusErrorMessage(status: number): string {
  if (status >= 500) {
    return "Server error while downloading receipt PDF. Please try again shortly.";
  }
  if (status === 401) return "Your session has expired. Please sign in again.";
  if (status === 403) return "You do not have permission to download this receipt.";
  if (status === 404) return "Receipt not found.";
  return "Could not download receipt PDF.";
}

export async function fetchInvoicePdfBlob(opts: {
  paymentId: string;
  baseUrl: string;
  getToken: () => string | null;
  refreshToken?: () => Promise<string | null>;
  fetchImpl?: typeof fetch;
}): Promise<{ blob: Blob; filename: string }> {
  const fetchFn = opts.fetchImpl ?? fetch;
  const cleanBase = opts.baseUrl.replace(/\/+$/, "");
  const url = `${cleanBase}/payments/${encodeURIComponent(opts.paymentId)}/invoice?download=1`;

  const send = (token: string | null) => {
    const headers: Record<string, string> = { Accept: "application/pdf" };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    return fetchFn(url, {
      method: "GET",
      credentials: "include",
      headers,
    });
  };

  let res = await send(opts.getToken());
  if (res.status === 401 && opts.refreshToken) {
    const refreshed = await opts.refreshToken();
    if (refreshed) {
      res = await send(refreshed);
    }
  }

  if (!res.ok) {
    const fallback = defaultStatusErrorMessage(res.status);
    if (res.status >= 500) {
      throw new Error(fallback);
    }
    let message = fallback;
    try {
      const text = await res.text();
      if (text) {
        const parsed = JSON.parse(text) as { message?: unknown };
        if (
          typeof parsed?.message === "string" &&
          parsed.message.trim() &&
          !/<[^>]+>/.test(parsed.message)
        ) {
          message = parsed.message.trim();
        }
      }
    } catch {
      // Keep sanitized fallback message when error body is not valid JSON.
    }
    throw new Error(message);
  }

  const contentType = (res.headers.get("content-type") ?? "").toLowerCase();
  if (
    contentType.includes("text/html") ||
    contentType.includes("application/json") ||
    contentType.includes("text/plain")
  ) {
    throw new Error("Received an invalid receipt PDF. Please try again.");
  }

  const bytes = new Uint8Array(await res.arrayBuffer());
  if (!isValidPdfBytes(bytes)) {
    throw new Error("Received an invalid receipt PDF. Please try again.");
  }

  return {
    blob: new Blob([bytes], { type: "application/pdf" }),
    filename: parseInvoiceFilename(
      res.headers.get("content-disposition"),
      opts.paymentId,
    ),
  };
}
