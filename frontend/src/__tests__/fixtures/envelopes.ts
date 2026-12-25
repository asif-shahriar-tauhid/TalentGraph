import type { ApiResponse } from "../../types/dashboard.types";

/** Individual field-level error payload returned for 422 validation failures. */
export interface ApiFieldError {
  field: string;
  message: string;
  code?: string;
}

/** Standard error envelope matching TalentGraph's `/api/v1/**` error contract. */
export interface ApiErrorEnvelope {
  success: false;
  statusCode: ApiErrorStatus;
  message: string;
  errorMessages?: ApiFieldError[];
  retryAfterSecs?: number;
}

/** Supported deterministic HTTP error status codes for mock route builders. */
export type ApiErrorStatus = 400 | 401 | 403 | 404 | 409 | 422 | 429 | 500;

/** Pagination inputs for list envelopes. */
export interface PaginationOptions {
  page?: number;
  limit?: number;
  total?: number;
  message?: string;
}

/** Optional metadata controlling HTTP mock delivery. */
export interface EnvelopeOptions {
  message?: string;
  delayMs?: number;
  headers?: Record<string, string>;
}

/**
 * Runtime-agnostic descriptor consumed by both Vitest mocks and Playwright
 * `page.route` handlers to emit deterministic API responses and latencies.
 */
export interface ApiMockDescriptor<T = unknown> {
  status: number;
  body: ApiResponse<T> | ApiErrorEnvelope;
  delayMs?: number;
  headers?: Record<string, string>;
}

/** Builds a deterministic HTTP `200 OK` success envelope. */
export function buildOkEnvelope<T>(
  data: T,
  options: EnvelopeOptions = {},
): ApiMockDescriptor<T> {
  const { message = "OK", delayMs, headers } = options;
  return {
    status: 200,
    body: {
      success: true,
      statusCode: 200,
      message,
      data,
    },
    ...(delayMs !== undefined ? { delayMs } : {}),
    ...(headers ? { headers } : {}),
  };
}

/** Builds a deterministic HTTP `201 Created` success envelope. */
export function buildCreatedEnvelope<T>(
  data: T,
  options: EnvelopeOptions = {},
): ApiMockDescriptor<T> {
  const { message = "Created", delayMs, headers } = options;
  return {
    status: 201,
    body: {
      success: true,
      statusCode: 201,
      message,
      data,
    },
    ...(delayMs !== undefined ? { delayMs } : {}),
    ...(headers ? { headers } : {}),
  };
}

/**
 * Slices `items` according to `page` and `limit` and returns a `200 OK`
 * envelope with deterministic `meta` totals for pagination testing.
 */
export function buildPaginatedEnvelope<T>(
  items: readonly T[],
  options: PaginationOptions = {},
): ApiMockDescriptor<T[]> {
  const limit = Math.max(1, options.limit ?? 10);
  const total = options.total ?? items.length;
  const totalPages = total === 0 ? 0 : Math.ceil(total / limit);
  const page = Math.max(1, options.page ?? 1);
  const start = (page - 1) * limit;
  const paged = items.slice(start, start + limit);

  return {
    status: 200,
    body: {
      success: true,
      statusCode: 200,
      message: options.message ?? "OK",
      data: paged,
      meta: {
        page,
        limit,
        total,
        totalPages,
      },
    },
  };
}

/** Builds a deterministic empty list `200 OK` envelope (`data: []`). */
export function buildEmptyListEnvelope<T = never>(
  options: PaginationOptions = {},
): ApiMockDescriptor<T[]> {
  return buildPaginatedEnvelope<T>([], {
    page: 1,
    limit: options.limit ?? 10,
    total: 0,
    message: options.message ?? "No records found",
  });
}

/** Wraps a `200 OK` envelope with a deterministic delay for skeleton/loading tests. */
export function buildDelayedEnvelope<T>(
  data: T,
  delayMs: number,
  options: Omit<EnvelopeOptions, "delayMs"> = {},
): ApiMockDescriptor<T> {
  return buildOkEnvelope(data, {
    ...options,
    delayMs: Math.max(0, delayMs),
  });
}

function createErrorDescriptor(
  status: ApiErrorStatus,
  defaultMessage: string,
  options: EnvelopeOptions & {
    errorMessages?: ApiFieldError[];
    retryAfterSecs?: number;
  } = {},
): ApiMockDescriptor<never> {
  const headers: Record<string, string> = { ...(options.headers ?? {}) };
  if (status === 429 && options.retryAfterSecs !== undefined) {
    headers["Retry-After"] = String(Math.max(1, options.retryAfterSecs));
  }

  return {
    status,
    body: {
      success: false,
      statusCode: status,
      message: options.message ?? defaultMessage,
      ...(options.errorMessages ? { errorMessages: options.errorMessages } : {}),
      ...(options.retryAfterSecs !== undefined
        ? { retryAfterSecs: options.retryAfterSecs }
        : {}),
    },
    ...(options.delayMs !== undefined ? { delayMs: options.delayMs } : {}),
    ...(Object.keys(headers).length > 0 ? { headers } : {}),
  };
}

/** Builds an HTTP `400 Bad Request` error descriptor. */
export function buildBadRequestError(
  options: EnvelopeOptions & { errorMessages?: ApiFieldError[] } = {},
): ApiMockDescriptor<never> {
  return createErrorDescriptor(400, "Invalid request payload.", options);
}

/** Builds an HTTP `401 Unauthorized` error descriptor. */
export function buildUnauthorizedError(
  options: EnvelopeOptions = {},
): ApiMockDescriptor<never> {
  return createErrorDescriptor(
    401,
    "Authentication required. Please sign in again.",
    options,
  );
}

/** Builds an HTTP `403 Forbidden` error descriptor. */
export function buildForbiddenError(
  options: EnvelopeOptions = {},
): ApiMockDescriptor<never> {
  return createErrorDescriptor(
    403,
    "You do not have permission to perform this action.",
    options,
  );
}

/** Builds an HTTP `404 Not Found` error descriptor. */
export function buildNotFoundError(
  options: EnvelopeOptions = {},
): ApiMockDescriptor<never> {
  return createErrorDescriptor(404, "Requested resource was not found.", options);
}

/** Builds an HTTP `409 Conflict` error descriptor. */
export function buildConflictError(
  options: EnvelopeOptions = {},
): ApiMockDescriptor<never> {
  return createErrorDescriptor(
    409,
    "Resource conflicts with existing state.",
    options,
  );
}

/** Builds an HTTP `422 Unprocessable Entity` validation error descriptor. */
export function buildValidationError(
  errorMessages: ApiFieldError[] = [
    { field: "body", message: "Validation failed.", code: "INVALID_INPUT" },
  ],
  options: EnvelopeOptions = {},
): ApiMockDescriptor<never> {
  return createErrorDescriptor(422, "Validation failed.", {
    ...options,
    errorMessages,
  });
}

/** Builds an HTTP `429 Too Many Requests` error descriptor with `Retry-After` header. */
export function buildRateLimitError(
  retryAfterSecs = 60,
  options: EnvelopeOptions = {},
): ApiMockDescriptor<never> {
  return createErrorDescriptor(
    429,
    "Monthly quota or rate limit exceeded. Please try again later.",
    { ...options, retryAfterSecs },
  );
}

/** Builds an HTTP `500 Internal Server Error` descriptor. */
export function buildServerError(
  options: EnvelopeOptions = {},
): ApiMockDescriptor<never> {
  return createErrorDescriptor(
    500,
    "Unexpected server error. Please try again shortly.",
    options,
  );
}

/** Default error preset map indexed by HTTP status code. */
export const API_ERROR_PRESETS: Record<ApiErrorStatus, () => ApiMockDescriptor<never>> = {
  400: () => buildBadRequestError(),
  401: () => buildUnauthorizedError(),
  403: () => buildForbiddenError(),
  404: () => buildNotFoundError(),
  409: () => buildConflictError(),
  422: () => buildValidationError(),
  429: () => buildRateLimitError(),
  500: () => buildServerError(),
};

/** Dispatches to the matching typed error descriptor builder by HTTP status. */
export function buildErrorEnvelope(
  status: ApiErrorStatus,
  overrides: EnvelopeOptions & {
    errorMessages?: ApiFieldError[];
    retryAfterSecs?: number;
  } = {},
): ApiMockDescriptor<never> {
  switch (status) {
    case 400:
      return buildBadRequestError(overrides);
    case 401:
      return buildUnauthorizedError(overrides);
    case 403:
      return buildForbiddenError(overrides);
    case 404:
      return buildNotFoundError(overrides);
    case 409:
      return buildConflictError(overrides);
    case 422:
      return buildValidationError(overrides.errorMessages, overrides);
    case 429:
      return buildRateLimitError(overrides.retryAfterSecs, overrides);
    case 500:
      return buildServerError(overrides);
  }
}
