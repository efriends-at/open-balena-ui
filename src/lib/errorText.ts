/** What went wrong, for the user: the server's message if it sent one. */
export const errorText = (error: unknown, fallback = String(error)): string =>
  (error as { body?: { message?: string } } | undefined)?.body?.message ??
  (error instanceof Error ? error.message : fallback);
