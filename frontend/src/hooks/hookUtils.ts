export function getApiErrorMessage(error: unknown, fallback: string): string {
  const err = error as { data?: { message?: string }; message?: string };
  return err?.data?.message || err?.message || fallback;
}
