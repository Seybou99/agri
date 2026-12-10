/**
 * Connexion Google sur Android : la fenêtre de comptes du téléphone (Google Play services).
 * Google reconnaît l'application à son nom de paquet et à l'empreinte SHA-1 de sa signature,
 * à déclarer dans la console Firebase pour chaque clé (EAS et Play Store).
 */
import { useCallback, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { GoogleSignin } from '@react-native-google-signin/google-signin';
import { GOOGLE_WEB_CLIENT_ID } from 'react-native-dotenv';

export function useGoogleAuth(onIdToken: (idToken: string) => Promise<void>) {
  const busyRef = useRef(false);
  const [loading, setLoading] = useState(false);
  const webClientId = GOOGLE_WEB_CLIENT_ID?.trim() || undefined;

  const signInWithGoogle = useCallback(async () => {
    if (!webClientId) {
      Alert.alert('Google', 'GOOGLE_WEB_CLIENT_ID manquant dans .env');
      return;
    }
    if (busyRef.current) return;
    busyRef.current = true;
    setLoading(true);
    try {
      // Le jeton est émis pour le client « Web », celui que Firebase vérifie
      GoogleSignin.configure({ webClientId });
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
      // Oublie le dernier compte choisi, pour que la liste des comptes réapparaisse
      await GoogleSignin.signOut().catch(() => null);
      const result = await GoogleSignin.signIn();
      if (result.type !== 'success') return;
      if (!result.data.idToken) throw new Error('Jeton Google manquant. Réessayez.');
      await onIdToken(result.data.idToken);
    } catch (e) {
      const code = (e as { code?: string }).code;
      Alert.alert(
        'Connexion Google',
        code === '10' || code === 'DEVELOPER_ERROR'
          ? 'Cette version de l’application n’est pas encore autorisée par Google. Utilisez la connexion par e-mail.'
          : e instanceof Error ? e.message : 'Erreur'
      );
    } finally {
      busyRef.current = false;
      setLoading(false);
    }
  }, [onIdToken, webClientId]);

  return { signInWithGoogle, googleLoading: loading, googleReady: true };
}
