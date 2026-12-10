/** Preuve que la demande vient d'un compte connecté, pour les services réservés du serveur. */
import { auth } from './firebase';

export const getIdToken = async (): Promise<string | undefined> => auth?.currentUser?.getIdToken();
