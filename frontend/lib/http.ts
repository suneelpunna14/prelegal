/** JSON requests to the backend's /api routes, which answer errors as {"detail": "..."}. */

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export const NETWORK_ERROR = "Could not reach Prelegal. Check your connection and try again.";
export const GENERIC_ERROR = "Something went wrong. Please try again.";

export interface RequestOptions {
  method?: string;
  /** Sent as JSON. */
  body?: unknown;
  /** Message when the server cannot be reached. */
  networkError?: string;
  /** Message for an error reply without a text detail (e.g. a validation error's list). */
  fallbackError?: string;
}

/**
 * Sends a request and returns the parsed JSON reply, or undefined for an empty
 * (or non-JSON) one. Throws ApiError with the server's message, or with status 0
 * when the server could not be reached.
 */
export async function requestJson<T>(
  path: string,
  { method = "GET", body, networkError = NETWORK_ERROR, fallbackError = GENERIC_ERROR }: RequestOptions = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      credentials: "same-origin",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, networkError);
  }
  const text = await response.text().catch(() => "");
  let data: unknown;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    data = undefined;
  }
  if (!response.ok) {
    const detail = typeof data === "object" && data !== null ? (data as { detail?: unknown }).detail : undefined;
    throw new ApiError(response.status, typeof detail === "string" ? detail : fallbackError);
  }
  return data as T;
}

/** The message to show for a failure: the error's own, or `fallback`. */
export function errorMessage(err: unknown, fallback = GENERIC_ERROR): string {
  return err instanceof Error && err.message ? err.message : fallback;
}
