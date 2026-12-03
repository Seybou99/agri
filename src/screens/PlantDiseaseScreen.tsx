/**
 * Diagnostic maladie de plante — photo + Pl@ntNet (via proxy Vercel)
 */

import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Image,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { AppNavigationProp } from '@navigation/AppNavigator';
import { Button, Icon, PressableScale, ScreenHeader, Segmented } from '@components/common';
import { DiseaseAdvice } from '@components/plantDisease/DiseaseAdvice';
import { identifyPlantDiseases, getProviderLabel } from '@services/plantnetDiseasesApi';
import type { PlantDiseaseProvider } from '@models/PlantDisease';
import type { PlantDiseaseMatch, PlantPart } from '@models/PlantDisease';
import {
  capturePlantPhoto,
  pickPlantPhotoFromGallery,
  MAX_PLANT_DISEASE_IMAGES,
  type PlantPhotoCapture,
} from '@utils/plantDiseaseImage';
import { colors, radius, spacing } from '@theme';

interface CapturedPhoto extends PlantPhotoCapture {
  id: string;
}

export const PlantDiseaseScreen: React.FC = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const [photos, setPhotos] = useState<CapturedPhoto[]>([]);
  const [loading, setLoading] = useState(false);
  /** Photo en cours de préparation (redimensionnement) */
  const [preparing, setPreparing] = useState(false);
  const [results, setResults] = useState<PlantDiseaseMatch[] | null>(null);
  const [quotaLeft, setQuotaLeft] = useState<number | undefined>();
  const [provider, setProvider] = useState<PlantDiseaseProvider | undefined>();
  const [fallbackUsed, setFallbackUsed] = useState(false);
  /** Bloque une nouvelle analyse tant que les photos n’ont pas changé (économie quota API). */
  const [analysisLocked, setAnalysisLocked] = useState(false);
  const [showOthers, setShowOthers] = useState(false);
  const [part, setPart] = useState<PlantPart>('leaf');

  const resetForNewPhotos = () => {
    setAnalysisLocked(false);
    setResults(null);
    setProvider(undefined);
    setFallbackUsed(false);
    setShowOthers(false);
  };

  const addPhoto = (capture: PlantPhotoCapture) => {
    setPhotos((prev) => {
      if (prev.length >= MAX_PLANT_DISEASE_IMAGES) return prev;
      return [...prev, { ...capture, id: `${Date.now()}_${prev.length}` }];
    });
    resetForNewPhotos();
  };

  const removePhoto = (id: string) => {
    setPhotos((prev) => prev.filter((p) => p.id !== id));
    resetForNewPhotos();
  };

  const handleCamera = async () => {
    if (preparing) return;
    try {
      setPreparing(true);
      const shot = await capturePlantPhoto();
      if (shot) addPhoto(shot);
    } catch (e) {
      Alert.alert('Caméra', e instanceof Error ? e.message : 'Erreur');
    } finally {
      setPreparing(false);
    }
  };

  const handleGallery = async () => {
    if (preparing) return;
    try {
      setPreparing(true);
      const shot = await pickPlantPhotoFromGallery();
      if (shot) addPhoto(shot);
    } catch (e) {
      Alert.alert('Galerie', e instanceof Error ? e.message : 'Erreur');
    } finally {
      setPreparing(false);
    }
  };

  const handleAnalyze = async () => {
    if (loading || analysisLocked) return;
    if (photos.length === 0) {
      Alert.alert('Photo requise', 'Prenez au moins une photo claire de la plante malade.');
      return;
    }
    setLoading(true);
    setResults(null);
    setProvider(undefined);
    try {
      const data = await identifyPlantDiseases(photos.map((p) => p.payload), part);
      setResults(data.results);
      setProvider(data.provider);
      setFallbackUsed(Boolean(data.fallbackUsed));
      setAnalysisLocked(true);
      setQuotaLeft(
        data.provider === 'kindwise'
          ? data.remainingCredits
          : data.remainingIdentificationRequests
      );
      if (data.results.length === 0) {
        Alert.alert(
          'Aucun résultat',
          `${getProviderLabel(data.provider)} n’a pas reconnu de maladie. Ajoutez ou remplacez la photo pour réessayer.`
        );
      }
    } catch (e) {
      Alert.alert('Analyse', e instanceof Error ? e.message : 'Erreur');
    } finally {
      setLoading(false);
    }
  };

  const formatScore = (score: number) => `${Math.round(score * 100)} %`;

  const canAnalyze = photos.length > 0 && !loading && !analysisLocked;
  const full = photos.length >= MAX_PLANT_DISEASE_IMAGES;
  const best = results?.[0];
  const others = results?.slice(1) ?? [];
  const matchName = (m: PlantDiseaseMatch) => m.label || m.description || m.name;

  // Seuils de confiance affichés à l'agriculteur
  const confidence = (score: number) =>
    score >= 0.6
      ? { label: 'Probable', color: colors.success }
      : score >= 0.3
        ? { label: 'Possible, à confirmer', color: colors.warning }
        : { label: 'Incertain', color: colors.error };

  const retake = () => {
    setPhotos([]);
    resetForNewPhotos();
  };

  // ── Résultat ──────────────────────────────────────────────────────────────
  if (best) {
    return (
      <SafeAreaView style={styles.container}>
        <ScreenHeader onBack={() => navigation.goBack()} icon="close" title="Résultat" />
        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          {photos[0] && <Image source={{ uri: photos[0].previewUri }} style={styles.myPhoto} />}

          <View style={styles.card}>
            <Text style={[styles.level, { color: confidence(best.score).color }]}>
              {confidence(best.score).label}
            </Text>
            <Text style={styles.diseaseName}>{matchName(best)}</Text>
            <View style={styles.track}>
              <View
                style={[
                  styles.fill,
                  {
                    width: `${Math.min(100, Math.round(best.score * 100))}%`,
                    backgroundColor: confidence(best.score).color,
                  },
                ]}
              />
            </View>
            <Text style={styles.muted}>Ressemblance : {formatScore(best.score)}</Text>
            {best.images?.[0]?.url?.m ? (
              <Image source={{ uri: best.images[0].url!.m }} style={styles.refImage} />
            ) : null}
            {best.about ? <Text style={styles.about}>{best.about}</Text> : null}
          </View>

          {best.score < 0.3 ? (
            <View style={styles.card}>
              <Text style={styles.adviceTitle}>Résultat trop incertain pour agir</Text>
              {[
                'Photographiez de près une seule feuille malade, nette, à la lumière du jour.',
                'Évitez le soleil direct, l’ombre de votre main et le flou.',
                'Ajoutez une 2e photo : le dessous de la feuille ou la plante entière.',
              ].map((tip) => (
                <Text key={tip} style={styles.tip}>• {tip}</Text>
              ))}
              <Text style={styles.muted}>Si le doute persiste, montrez la plante à un conseiller agricole.</Text>
            </View>
          ) : (
            <DiseaseAdvice treatment={best.treatment} />
          )}

          <Text style={styles.muted}>
            Résultat indicatif. Confirmez avec un agronome avant de traiter. Source :{' '}
            {getProviderLabel(provider)}
            {fallbackUsed ? ' (bascule automatique)' : ''}.
          </Text>

          {others.length > 0 && (
            <Button
              title={showOthers ? 'Masquer' : 'Autres possibilités'}
              variant="outline"
              onPress={() => setShowOthers((v) => !v)}
              fullWidth
            />
          )}
          {showOthers &&
            others.map((item, index) => (
              <View key={`${item.name}-${index}`} style={styles.otherRow}>
                <Text style={styles.otherName}>{matchName(item)}</Text>
                <Text style={styles.otherScore}>{formatScore(item.score)}</Text>
              </View>
            ))}

          {quotaLeft != null && (
            <Text style={styles.quota}>
              {provider === 'kindwise'
                ? `Crédits Kindwise restants : ${quotaLeft}`
                : `Identifications Pl@ntNet restantes aujourd’hui : ${quotaLeft}`}
            </Text>
          )}

          <PressableScale style={styles.link} onPress={() => navigation.navigate('DiagnosticMap')}>
            <Text style={styles.linkText}>Analyser aussi mon champ</Text>
          </PressableScale>
        </ScrollView>
        <View style={styles.footer}>
          <Button title="Reprendre une photo" onPress={retake} fullWidth />
        </View>
      </SafeAreaView>
    );
  }

  // ── Prise de vue ──────────────────────────────────────────────────────────
  const hint = loading
    ? 'Analyse en cours…'
    : preparing
      ? 'Préparation de la photo…'
    : photos.length === 0
      ? part === 'fruit'
        ? 'Photographiez de près le fruit malade, en pleine lumière'
        : 'Photographiez de près une feuille malade, nette et en pleine lumière'
      : full
        ? `${MAX_PLANT_DISEASE_IMAGES} photos prêtes`
        : 'Ajoutez un autre angle, ou analysez';

  return (
    <SafeAreaView style={styles.camera}>
      <ScreenHeader
        onBack={() => navigation.goBack()}
        icon="close"
        right={
          <Text style={styles.counter}>
            {photos.length} / {MAX_PLANT_DISEASE_IMAGES}
          </Text>
        }
      />

      <Text style={styles.hint} accessibilityLiveRegion="polite">
        {hint}
      </Text>
      <Segmented
        style={styles.parts}
        options={[
          { key: 'leaf', label: 'Feuille' },
          { key: 'fruit', label: 'Fruit' },
          { key: 'auto', label: 'Autre' },
        ]}
        value={part}
        onChange={(p) => {
          setPart(p);
          if (analysisLocked) resetForNewPhotos();
        }}
      />

      <View style={styles.frame}>
        {loading || preparing ? (
          <ActivityIndicator size="large" color={colors.accent} />
        ) : photos.length > 0 ? (
          <Image source={{ uri: photos[photos.length - 1].previewUri }} style={styles.preview} />
        ) : (
          <Icon name="camera" size={72} color={colors.accent} strokeWidth={1.5} />
        )}
      </View>

      <View style={styles.slots}>
        {Array.from({ length: MAX_PLANT_DISEASE_IMAGES }, (_, i) => {
          const photo = photos[i];
          return photo ? (
            <PressableScale
              key={photo.id}
              onPress={() => removePhoto(photo.id)}
              accessibilityLabel={`Retirer la photo ${i + 1}`}
            >
              <Image source={{ uri: photo.previewUri }} style={styles.slot} />
              <View style={styles.slotRemove}>
                <Icon name="close" size={12} color={colors.white} strokeWidth={3} />
              </View>
            </PressableScale>
          ) : (
            <View key={`empty-${i}`} style={[styles.slot, styles.slotEmpty]}>
              <Text style={styles.slotNumber}>{i + 1}</Text>
            </View>
          );
        })}
      </View>

      <View style={styles.controls}>
        <View style={styles.control}>
          <PressableScale
            style={[styles.gallery, full && styles.disabled]}
            onPress={handleGallery}
            disabled={full || loading || preparing}
            accessibilityLabel="Choisir dans la galerie"
          >
            <Icon name="image" size={26} color={colors.white} />
          </PressableScale>
          <Text style={styles.controlLabel}>Galerie</Text>
        </View>
        <View style={styles.control}>
          <PressableScale
            style={[styles.shutter, full && styles.disabled]}
            scaleTo={0.92}
            onPress={handleCamera}
            disabled={full || loading || preparing}
            accessibilityLabel="Prendre une photo"
          >
            <Icon name="camera" size={32} color={colors.onAccent} />
          </PressableScale>
        </View>
        <View style={styles.control} />
      </View>

      <View style={styles.footerDark}>
        <PressableScale
          style={[styles.analyze, !canAnalyze && styles.disabled]}
          onPress={handleAnalyze}
          disabled={!canAnalyze}
        >
          <Text style={styles.analyzeText}>
            {analysisLocked ? 'Analyse effectuée' : 'Analyser la plante'}
          </Text>
        </PressableScale>
        {analysisLocked && (
          <Text style={styles.lockedHint}>Changez une photo pour relancer l'analyse.</Text>
        )}
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  scroll: { paddingHorizontal: spacing.md, paddingBottom: spacing.lg, gap: spacing.md },
  myPhoto: { width: '100%', height: 200, borderRadius: radius.xl },
  card: { padding: spacing.lg, borderRadius: radius.xl, backgroundColor: colors.white },
  muted: { fontSize: 15, lineHeight: 22, color: colors.text.secondary },
  level: { fontSize: 15, fontWeight: '700' },
  about: { fontSize: 14, lineHeight: 20, color: colors.text.secondary, marginTop: spacing.md },
  adviceTitle: { fontSize: 18, fontWeight: '700', color: colors.text.primary, marginBottom: spacing.sm },
  tip: { fontSize: 15, lineHeight: 22, color: colors.text.primary, marginBottom: spacing.xs },
  parts: { marginHorizontal: spacing.md, marginTop: spacing.sm },
  diseaseName: { fontSize: 26, fontWeight: '700', color: colors.text.primary, marginTop: 4 },
  track: {
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.gray[200],
    marginVertical: spacing.sm,
    overflow: 'hidden',
  },
  fill: { height: 10, borderRadius: 5, backgroundColor: colors.warning },
  refImage: { width: '100%', height: 150, borderRadius: radius.sm, marginTop: spacing.md },
  otherRow: {
    flexDirection: 'row',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.white,
  },
  otherName: { flex: 1, fontSize: 15, color: colors.text.primary },
  otherScore: { fontSize: 15, fontWeight: '700', color: colors.primary },
  quota: { fontSize: 13, color: colors.text.secondary, textAlign: 'center' },
  link: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  linkText: { fontSize: 16, fontWeight: '600', color: colors.primary },
  footer: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm },

  camera: { flex: 1, backgroundColor: '#0C120E' },
  counter: { fontSize: 16, fontWeight: '700', color: colors.white },
  hint: { fontSize: 17, color: colors.white, textAlign: 'center', paddingHorizontal: spacing.lg },
  frame: {
    flex: 1,
    margin: spacing.md,
    borderRadius: radius.xl,
    borderWidth: 2,
    borderColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  preview: { width: '100%', height: '100%', resizeMode: 'cover' },
  slots: { flexDirection: 'row', justifyContent: 'center', gap: spacing.md },
  slot: { width: 56, height: 56, borderRadius: 14 },
  slotEmpty: {
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: 'rgba(255,255,255,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotNumber: { color: '#C8D3CB', fontSize: 17, fontWeight: '700' },
  slotRemove: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.error,
    alignItems: 'center',
    justifyContent: 'center',
  },
  controls: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.md },
  control: { flex: 1, alignItems: 'center', gap: 4 },
  controlLabel: { fontSize: 13, color: colors.white },
  gallery: {
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutter: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 5,
    borderColor: colors.white,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: { opacity: 0.4 },
  footerDark: { paddingHorizontal: spacing.md, paddingBottom: spacing.sm, gap: spacing.xs },
  analyze: {
    minHeight: 56,
    borderRadius: radius.md,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  analyzeText: { fontSize: 17, fontWeight: '700', color: colors.onAccent },
  lockedHint: { fontSize: 13, color: '#C8D3CB', textAlign: 'center' },
});
