/** Base path of the API. Same origin in production (Nginx proxies /api/), proxied by Vite in development. */
export const API_BASE: string = import.meta.env.VITE_API_BASE ?? '/api/v1';

/** Error returned by the API (uniform body: { statusCode, error, message, path, timestamp }). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

// --- X-Served-By tracking: which API instance answered the last request (shown in the footer) ---
type ServedByListener = (instance: string) => void;
const servedByListeners = new Set<ServedByListener>();
let lastServedBy: string | null = null;

export function subscribeServedBy(listener: ServedByListener): () => void {
  servedByListeners.add(listener);
  return () => servedByListeners.delete(listener);
}

export function getLastServedBy(): string | null {
  return lastServedBy;
}

function recordServedBy(instance: string | null): void {
  if (!instance || instance === lastServedBy) return;
  lastServedBy = instance;
  servedByListeners.forEach((listener) => listener(instance));
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  form?: FormData;
  token?: string | null;
  /** Return the response untouched (binary downloads). */
  raw?: boolean;
}

/** Performs a request and returns the parsed body together with the raw response (for headers). */
export async function send<T>(path: string, options: RequestOptions = {}): Promise<{ data: T; response: Response }> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  let body: BodyInit | undefined;
  if (options.form) {
    body = options.form; // the browser sets the multipart boundary itself
  } else if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body);
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, { method: options.method ?? 'GET', headers, body });
  } catch {
    throw new ApiError(0, 'No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.');
  }
  recordServedBy(response.headers.get('X-Served-By'));

  if (!response.ok) {
    throw new ApiError(response.status, await errorMessage(response));
  }
  if (options.raw || response.status === 204) {
    return { data: undefined as T, response };
  }
  return { data: (await response.json()) as T, response };
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { data } = await send<T>(path, options);
  return data;
}

async function errorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { message?: string | string[] };
    if (Array.isArray(body.message)) return body.message.join('. ');
    if (body.message) return body.message;
  } catch {
    // Not JSON (for example a proxy error page): fall through to the generic text.
  }
  return response.status === 503
    ? 'El servicio no está disponible en este momento. Inténtalo de nuevo.'
    : `Error ${response.status}`;
}

/** Downloads a protected file (the token is required, so a plain link is not enough). */
export async function downloadFile(path: string, token: string, filename: string): Promise<void> {
  const { response } = await send<never>(path, { token, raw: true });
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
