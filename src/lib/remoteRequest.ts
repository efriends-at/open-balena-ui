// Requests to the UI server's /remote/* routes, which run fixed host OS commands on one device.
// They answer with JSON, or stream NDJSON events (one JSON object per line) for longer jobs.

export type RemoteBody = Record<string, unknown>;

const post = (jwt: string, path: string, body: RemoteBody, signal?: AbortSignal): Promise<Response> =>
  fetch(path, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${jwt}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });

const failure = async (response: Response): Promise<Error> => {
  const result = (await response.json().catch(() => undefined)) as { message?: string } | undefined;
  return new Error(result?.message ?? `${response.status} ${response.statusText}`);
};

export const remoteJson = async <T>(jwt: string, path: string, body: RemoteBody, signal?: AbortSignal): Promise<T> => {
  const response = await post(jwt, path, body, signal);
  if (!response.ok) throw await failure(response);
  return (await response.json()) as T;
};

/** Splits a byte stream into lines; the last, unterminated line is kept for the next chunk. */
export const ndjsonLines = (pending: string, chunk: string, done: boolean): { lines: string[]; pending: string } => {
  const lines = (pending + chunk).split('\n');
  const rest = done ? '' : (lines.pop() ?? '');
  return { lines: lines.filter((line) => line.trim()), pending: rest };
};

/** Calls `onEvent` for every streamed event; resolves when the stream ends. */
export const remoteEvents = async <E>(
  jwt: string,
  path: string,
  body: RemoteBody,
  onEvent: (event: E) => void,
  signal?: AbortSignal,
): Promise<void> => {
  const response = await post(jwt, path, body, signal);
  if (!response.ok || !response.body) throw await failure(response);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let pending = '';
  for (;;) {
    const { done, value } = await reader.read();
    const next = ndjsonLines(pending, decoder.decode(value, { stream: !done }), done);
    pending = next.pending;
    next.lines.forEach((line) => onEvent(JSON.parse(line) as E));
    if (done) return;
  }
};
