export function toolSuccess(data: unknown): string {
  return JSON.stringify({ ok: true, data });
}

export function toolFailure(error: string, message: string): string {
  return JSON.stringify({ ok: false, error, message });
}

// The error code of a tool result, or undefined when it succeeded or is not one of ours.
export function toolErrorCode(content: string): string | undefined {
  try {
    const result = JSON.parse(content) as { ok?: boolean; error?: unknown };
    return result.ok === false && typeof result.error === 'string' ? result.error : undefined;
  } catch {
    return undefined;
  }
}
