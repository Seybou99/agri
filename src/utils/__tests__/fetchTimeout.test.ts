import { fetchWithTimeout, NetworkTimeoutError, SLOW_NETWORK_MESSAGE } from '../fetchTimeout';

/** Un fetch qui ne répond jamais, sauf s'il est annulé */
const hangingFetch = jest.fn(
  (_input: unknown, init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => {
        const e = new Error('Aborted');
        e.name = 'AbortError';
        reject(e);
      });
    })
) as unknown as typeof fetch;

describe('délai maximal des appels réseau', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('abandonne après le délai avec un message clair', async () => {
    const pending = fetchWithTimeout('https://exemple.ml', {}, 1000, hangingFetch);
    jest.advanceTimersByTime(1000);
    await expect(pending).rejects.toBeInstanceOf(NetworkTimeoutError);
    await expect(pending).rejects.toThrow(SLOW_NETWORK_MESSAGE);
  });

  it('laisse passer une réponse rapide', async () => {
    const ok = { ok: true } as Response;
    const fast = jest.fn(async () => ok) as unknown as typeof fetch;
    await expect(fetchWithTimeout('https://exemple.ml', {}, 1000, fast)).resolves.toBe(ok);
  });

  it('transmet les autres erreurs réseau telles quelles', async () => {
    const broken = jest.fn(async () => {
      throw new TypeError('Network request failed');
    }) as unknown as typeof fetch;
    await expect(fetchWithTimeout('https://exemple.ml', {}, 1000, broken)).rejects.toThrow(
      'Network request failed'
    );
  });
});

describe('installFetchTimeout', () => {
  it('ajoute le délai aux appels sans signal et respecte un signal fourni', async () => {
    const original = global.fetch;
    const base = jest.fn(async () => ({ ok: true }) as Response);
    global.fetch = base as unknown as typeof fetch;
    jest.isolateModules(() => {
      require('../fetchTimeout').installFetchTimeout();
    });

    await fetch('https://exemple.ml/a');
    const ownSignal = new AbortController().signal;
    await fetch('https://exemple.ml/b', { signal: ownSignal });

    expect((base.mock.calls[0] as unknown[])[1]).toHaveProperty('signal');
    expect((base.mock.calls[1] as unknown[])[1]).toEqual({ signal: ownSignal });
    global.fetch = original;
  });
});
