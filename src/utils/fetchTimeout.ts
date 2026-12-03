/**
 * Délai maximal pour tous les appels réseau de l'application.
 * Sans lui, une requête en 2G peut attendre plusieurs minutes sans message.
 * Un appel qui fournit déjà son propre signal d'annulation garde le sien.
 */
export const DEFAULT_TIMEOUT_MS = 25_000;
/** Envoi de photos (diagnostic) : plus long, une image pèse plusieurs centaines de Ko */
export const UPLOAD_TIMEOUT_MS = 60_000;

export const SLOW_NETWORK_MESSAGE =
  'La connexion est trop lente ou coupée. Réessayez quand le réseau sera meilleur.';

export class NetworkTimeoutError extends Error {
  constructor() {
    super(SLOW_NETWORK_MESSAGE);
    this.name = 'NetworkTimeoutError';
  }
}

/** fetch avec un délai maximal ; lève NetworkTimeoutError quand il est dépassé. */
export function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs = DEFAULT_TIMEOUT_MS,
  baseFetch: typeof fetch = fetch
): Promise<Response> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  return baseFetch(input, { ...init, signal: controller.signal })
    .catch((e) => {
      throw timedOut ? new NetworkTimeoutError() : e;
    })
    .finally(() => clearTimeout(timer));
}

let installed = false;

/** À appeler une fois au démarrage : chaque fetch sans signal reçoit le délai par défaut. */
export function installFetchTimeout(): void {
  if (installed || typeof globalThis.fetch !== 'function') return;
  installed = true;
  const original = globalThis.fetch.bind(globalThis);
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) =>
    init?.signal
      ? original(input, init)
      : fetchWithTimeout(input, init, DEFAULT_TIMEOUT_MS, original)) as typeof fetch;
}
