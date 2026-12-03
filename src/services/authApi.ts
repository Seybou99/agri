/** Appel à notre serveur au nom de l'utilisateur connecté (jeton Firebase). */
import { auth } from '@config/firebase';
import { getApiBaseUrl } from '@config/apiBase';
import { fetchWithTimeout } from '@utils/fetchTimeout';

export async function postAsUser<T>(path: string, body: unknown): Promise<T> {
  const user = auth?.currentUser;
  if (!user) throw new Error('Connectez-vous pour continuer.');
  const base = getApiBaseUrl();
  if (!base) throw new Error('Serveur non configuré.');

  const token = await user.getIdToken();
  const res = await fetchWithTimeout(`${base}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error(String(json.error ?? `Erreur serveur (${res.status})`));
  return json as T;
}
