/**
 * Firebase côté serveur (droits complets) : seul le serveur peut écrire commandes et ventes.
 * Variables Vercel : FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY.
 */
import type { VercelRequest } from '@vercel/node';
import { cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

let app: App | null = null;

export function getAdmin(): { db: Firestore; app: App } | null {
  if (!app) {
    const projectId = process.env.FIREBASE_PROJECT_ID;
    const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
    // La clé est souvent collée avec des « \n » littéraux
    const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');
    if (!projectId || !clientEmail || !privateKey) return null;
    app = getApps()[0] ?? initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) });
  }
  return { app, db: getFirestore(app) };
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Utilisateur connecté, d'après le jeton Firebase envoyé par l'application */
export async function requireUser(req: VercelRequest, admin: { app: App }) {
  const header = String(req.headers.authorization ?? '');
  // « x-firebase-token » : pour les réponses mises en cache par Vercel, qui ignore le cache avec « Authorization »
  const token = header.startsWith('Bearer ') ? header.slice(7) : String(req.headers['x-firebase-token'] ?? '');
  if (!token) throw new HttpError(401, 'Connectez-vous pour continuer.');
  try {
    return await getAuth(admin.app).verifyIdToken(token);
  } catch (e) {
    // La raison (projet différent, jeton périmé…) reste dans les journaux, sans le jeton lui-même
    const { code, message } = e as { code?: string; message?: string };
    console.warn('Jeton refusé :', code, message);
    throw new HttpError(401, 'Session expirée : reconnectez-vous.');
  }
}
