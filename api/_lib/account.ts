/** POST /api/v1/account/delete — { confirm: true } : le compte connecté se supprime lui-même. */
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getAuth } from 'firebase-admin/auth';
import { eraseAccount } from './eraseAccount';
import { getAdmin, HttpError, requireUser } from './firebaseAdmin';

/** Une suppression ne se fait que juste après s'être identifié */
const RECENT_SECONDS = 10 * 60;

export async function handleDeleteAccount(req: VercelRequest, res: VercelResponse) {
  const admin = getAdmin();
  if (!admin) {
    res.status(503).json({ error: 'Suppression indisponible : serveur non configuré.' });
    return;
  }
  try {
    const user = await requireUser(req, admin);
    if ((req.body ?? {}).confirm !== true) throw new HttpError(400, 'Confirmation manquante.');
    if (Date.now() / 1000 - user.auth_time > RECENT_SECONDS) {
      res.status(403).json({ code: 'recent-login', error: 'Par sécurité, reconnectez-vous puis recommencez.' });
      return;
    }
    await eraseAccount(admin.db, getAuth(admin.app), user.uid);
    res.status(200).json({ deleted: true });
  } catch (e) {
    if (e instanceof HttpError) {
      res.status(e.status).json({ error: e.message });
      return;
    }
    console.error('account:', e);
    res.status(500).json({ error: 'La suppression n’a pas abouti. Réessayez plus tard.' });
  }
}
