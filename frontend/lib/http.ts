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
const GENERIC_ERROR = "Something went wrong. Please try again.";

/**
 * Sends a request (with a JSON body if given) and returns the parsed JSON reply,
 * or undefined for an empty one. Throws ApiError with the server's message, or
 * with status 0 when the server could not be reached.
 */
export async function requestJson<T>(path: string, { method = "GET", body }: { method?: string; body?: unknown } = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      credentials: "same-origin",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, NETWORK_ERROR);
  }
  const text = await response.text().catch(() => "");
  let data: unknown;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    data = undefined;
  }
  if (!response.ok) {
    // Validation errors carry a list rather than a string: show a generic message for those.
    const detail = typeof data === "object" && data !== null ? (data as { detail?: unknown }).detail : undefined;
    throw new ApiError(response.status, typeof detail === "string" ? detail : GENERIC_ERROR);
  }
  return data as T;
}
