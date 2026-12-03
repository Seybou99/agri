/** Appel à notre serveur au nom de l'utilisateur connecté (jeton Firebase). */
import { auth } from '@config/firebase';
import { getApiBaseUrl } from '@config/apiBase';

const TIMEOUT_MS = 20000;

export async function postAsUser<T>(path: string, body: unknown): Promise<T> {
  const user = auth?.currentUser;
  if (!user) throw new Error('Connectez-vous pour continuer.');
  const base = getApiBaseUrl();
  if (!base) throw new Error('Serveur non configuré.');

  const token = await user.getIdToken();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) throw new Error(String(json.error ?? `Erreur serveur (${res.status})`));
    return json as T;
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') {
      throw new Error('Le serveur ne répond pas. Vérifiez votre connexion et réessayez.');
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
}
