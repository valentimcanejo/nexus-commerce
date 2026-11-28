export function toolSuccess(data: unknown): string {
  return JSON.stringify({ ok: true, data });
}

export function toolFailure(error: string, message: string): string {
  return JSON.stringify({ ok: false, error, message });
}
