// Écran de sélection du terrain — OpenStreetMap (WebView) + 4 modes de localisation

import React, { useCallback, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  TextInput,
  Platform,
  ScrollView,
  KeyboardAvoidingView,
  Keyboard,
} from 'react-native';
import { WebView } from 'react-native-webview';
import * as Location from 'expo-location';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, spacing } from '@theme';
import { Button, Icon, PressableScale, SearchField, Segmented } from '@components/common';
import { useTabBarSpace } from '@navigation/useTabBarSpace';
import { geocodePlace } from '@services/geocoding';
import { xyToLatLng, type UtmZone } from '@utils/utmToLatLng';
import { triggerHaptic } from '@utils/haptics';

type CoordMode = 'gps' | 'xy';

const MALI_LAT = 12.6392;
const MALI_LNG = -8.0029;

const buildMapHtml = (lat: number, lng: number, zoom: number) => `
<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no"/>
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <style>* { margin:0; padding:0; box-sizing:border-box; } html,body,#map { width:100%; height:100%; }</style>
</head>
<body>
  <div id="map"></div>
  <script>
    var map = L.map('map', { zoomControl: true }).setView([${lat},${lng}],${zoom});
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(map);
    var marker = null;
    function setMarker(lat, lng) {
      if (marker) map.removeLayer(marker);
      marker = L.marker([lat, lng]).addTo(map)
        .bindPopup('<b>Parcelle</b><br>' + lat.toFixed(5) + ', ' + lng.toFixed(5)).openPopup();
      window.ReactNativeWebView.postMessage(JSON.stringify({ lat: lat, lng: lng }));
    }
    map.on('click', function(e) { setMarker(e.latlng.lat, e.latlng.lng); });
    window.goToLocation = function(lat, lng) { map.setView([lat,lng],13); setMarker(lat,lng); };
  </script>
</body>
</html>
`;

export const DiagnosticMapScreen: React.FC = () => {
  const webViewRef = useRef<WebView>(null);
  const skipNameReset = useRef(false);
  const [marker, setMarker]         = useState<{ lat: number; lng: number } | null>(null);
  const [showCoords, setShowCoords] = useState(false);
  const [coordMode, setCoordMode]   = useState<CoordMode>('gps');
  const [placeName, setPlaceName]   = useState<string | undefined>();
  const [mapReady, setMapReady]     = useState(false);

  // Lieu
  const [searchQuery, setSearchQuery] = useState('');
  const [loadingGeo, setLoadingGeo]   = useState(false);

  // Position GPS
  const [loadingPos, setLoadingPos] = useState(false);

  // Lat/Long manuel
  const [latInput, setLatInput] = useState('');
  const [lngInput, setLngInput] = useState('');

  // X/Y UTM
  const [xInput, setXInput]     = useState('');
  const [yInput, setYInput]     = useState('');
  const [utmZone, setUtmZone]   = useState<UtmZone>(29);

  const insets    = useSafeAreaInsets();
  const navigation = useNavigation();

  const getRootStack = useCallback(() => {
    let nav: any = navigation;
    while (nav?.getParent?.()) nav = nav.getParent();
    return nav;
  }, [navigation]);

  const moveMapTo = useCallback((lat: number, lng: number) => {
    webViewRef.current?.injectJavaScript(`window.goToLocation(${lat},${lng}); true;`);
  }, []);

  const onMapMessage = useCallback((e: { nativeEvent: { data: string } }) => {
    try {
      const { lat, lng } = JSON.parse(e.nativeEvent.data);
      setMarker({ lat, lng });
      // Un nouveau repère annule le nom trouvé par la recherche
      setPlaceName((name) => (skipNameReset.current ? name : undefined));
      skipNameReset.current = false;
    } catch {}
  }, []);

  const goToMyPosition = useCallback(async () => {
    triggerHaptic();
    setLoadingPos(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission refusée', 'Autorisez la localisation dans vos paramètres.');
        return;
      }
      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const { latitude, longitude } = loc.coords;
      setPlaceName(undefined);
      setMarker({ lat: latitude, lng: longitude });
      moveMapTo(latitude, longitude);
    } catch {
      Alert.alert('Erreur', 'Impossible d\'obtenir votre position.');
    } finally {
      setLoadingPos(false);
    }
  }, [moveMapTo]);

  const searchPlace = useCallback(async () => {
    const q = searchQuery.trim();
    if (!q) return;
    Keyboard.dismiss();
    setLoadingGeo(true);
    try {
      const result = await geocodePlace(q);
      if (result) {
        setMarker({ lat: result.lat, lng: result.lng });
        setPlaceName(q);
        skipNameReset.current = true;
        moveMapTo(result.lat, result.lng);
      } else {
        Alert.alert('Introuvable', `Aucun résultat pour « ${q} ».`);
      }
    } catch {
      Alert.alert('Erreur', 'Impossible de rechercher ce lieu.');
    } finally {
      setLoadingGeo(false);
    }
  }, [searchQuery, moveMapTo]);

  const applyGps = useCallback(() => {
    const lat = parseFloat(latInput.replace(',', '.').trim());
    const lng = parseFloat(lngInput.replace(',', '.').trim());
    if (Number.isNaN(lat) || Number.isNaN(lng)) {
      Alert.alert('Invalide', 'Entrez une latitude et longitude valides (ex. 12.64 et -8.00).');
      return;
    }
    setMarker({ lat, lng });
    moveMapTo(lat, lng);
  }, [latInput, lngInput, moveMapTo]);

  const applyXy = useCallback(() => {
    const x = parseFloat(xInput.replace(/\s/g, '').replace(',', '.'));
    const y = parseFloat(yInput.replace(/\s/g, '').replace(',', '.'));
    if (Number.isNaN(x) || Number.isNaN(y)) {
      Alert.alert('Invalide', 'Entrez X et Y (ex. 683849 et 1402776).');
      return;
    }
    const result = xyToLatLng(x, y, utmZone);
    if (result) {
      setMarker({ lat: result.lat, lng: result.lng });
      moveMapTo(result.lat, result.lng);
    } else {
      Alert.alert('Conversion impossible', 'Vérifiez X, Y et la zone UTM.');
    }
  }, [xInput, yInput, utmZone, moveMapTo]);

  const goToConfig = useCallback(() => {
    if (!marker) {
      Alert.alert('Emplacement requis', 'Sélectionnez une parcelle sur la carte.');
      return;
    }
    triggerHaptic();
    getRootStack()?.navigate('DiagnosticConfig', {
      lat: marker.lat,
      lng: marker.lng,
      locationName: placeName,
    });
  }, [marker, placeName, getRootStack]);

  // Dans l'onglet, la barre flottante recouvre le bas de l'écran
  const tabSpace = useTabBarSpace();
  const inTab = navigation.getState()?.type === 'tab';
  const bottomSpace = inTab && tabSpace > 0 ? tabSpace + spacing.sm : Math.max(insets.bottom, spacing.md);

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.mapContainer}>
        <WebView
          ref={webViewRef}
          source={{ html: buildMapHtml(MALI_LAT, MALI_LNG, 6) }}
          style={styles.map}
          onMessage={onMapMessage}
          onLoad={() => setMapReady(true)}
          javaScriptEnabled
          domStorageEnabled
          startInLoadingState
          renderLoading={() => (
            <View style={styles.mapLoading}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={styles.mapLoadingText}>Chargement de la carte…</Text>
            </View>
          )}
        />

        <View style={[styles.topRow, { top: insets.top + spacing.sm }]} pointerEvents="box-none">
          {navigation.canGoBack() && (
            <PressableScale style={styles.backBtn} onPress={() => navigation.goBack()} accessibilityLabel="Retour">
              <Icon name="back" strokeWidth={2.5} />
            </PressableScale>
          )}
          <View style={styles.pill}>
            <Text style={styles.pillText}>Étape 1 sur 3</Text>
          </View>
        </View>
      </View>

      <View style={[styles.panel, { paddingBottom: bottomSpace }]}>
        <ScrollView
          style={styles.panelScroll}
          contentContainerStyle={styles.panelContent}
          keyboardShouldPersistTaps="handled"
          bounces={false}
        >
          <Text style={styles.title}>Où est votre champ ?</Text>
          <Text style={styles.help}>
            {marker
              ? `Repère posé : ${placeName ?? `${marker.lat.toFixed(4)}, ${marker.lng.toFixed(4)}`}`
              : 'Touchez la carte pour poser le repère.'}
          </Text>

          <Button
            title="Utiliser ma position"
            variant="outline"
            onPress={goToMyPosition}
            loading={loadingPos}
            disabled={!mapReady}
            fullWidth
          />

          <View style={styles.row}>
            <SearchField
              style={styles.flex}
              value={searchQuery}
              onChangeText={setSearchQuery}
              onSubmitEditing={searchPlace}
              placeholder="Village ou ville"
            />
            {loadingGeo ? (
              <ActivityIndicator color={colors.primary} />
            ) : searchQuery.trim() ? (
              <PressableScale style={styles.smallBtn} onPress={searchPlace}>
                <Text style={styles.smallBtnText}>Chercher</Text>
              </PressableScale>
            ) : null}
          </View>

          <PressableScale style={styles.link} onPress={() => setShowCoords((v) => !v)}>
            <Text style={styles.linkText}>{showCoords ? 'Masquer les coordonnées' : "J'ai des coordonnées"}</Text>
          </PressableScale>

          {showCoords && (
            <View style={styles.coords}>
              <Segmented
                options={[
                  { key: 'gps', label: 'Latitude / longitude' },
                  { key: 'xy', label: 'X / Y (plan)' },
                ]}
                value={coordMode}
                onChange={setCoordMode}
              />
              {coordMode === 'xy' && (
                <Segmented
                  options={[
                    { key: '29', label: 'Zone 29N' },
                    { key: '30', label: 'Zone 30N' },
                  ]}
                  value={utmZone === 29 ? '29' : '30'}
                  onChange={(z) => setUtmZone(z === '29' ? 29 : 30)}
                />
              )}
              <View style={styles.row}>
                <TextInput
                  style={styles.input}
                  value={coordMode === 'gps' ? latInput : xInput}
                  onChangeText={coordMode === 'gps' ? setLatInput : setXInput}
                  placeholder={coordMode === 'gps' ? 'Latitude (12.6392)' : 'X (Est)'}
                  placeholderTextColor={colors.gray[600]}
                  keyboardType="numbers-and-punctuation"
                />
                <TextInput
                  style={styles.input}
                  value={coordMode === 'gps' ? lngInput : yInput}
                  onChangeText={coordMode === 'gps' ? setLngInput : setYInput}
                  placeholder={coordMode === 'gps' ? 'Longitude (-8.00)' : 'Y (Nord)'}
                  placeholderTextColor={colors.gray[600]}
                  keyboardType="numbers-and-punctuation"
                />
              </View>
              <Button
                title="Placer sur la carte"
                variant="outline"
                onPress={() => {
                  setPlaceName(undefined);
                  if (coordMode === 'gps') applyGps();
                  else applyXy();
                }}
                disabled={coordMode === 'gps' ? !latInput.trim() || !lngInput.trim() : !xInput.trim() || !yInput.trim()}
                fullWidth
              />
            </View>
          )}
        </ScrollView>

        <Button title="Continuer" onPress={goToConfig} disabled={!marker} fullWidth style={styles.continueBtn} />
      </View>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.white },
  flex: { flex: 1 },
  mapContainer: { flex: 1 },
  map: { flex: 1 },
  mapLoading: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.gray[100],
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing.md,
  },
  mapLoadingText: { fontSize: 15, color: colors.text.secondary },
  topRow: {
    position: 'absolute',
    left: spacing.md,
    right: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: spacing.sm,
  },
  backBtn: {
    position: 'absolute',
    left: 0,
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
  },
  pill: {
    height: 44,
    paddingHorizontal: spacing.md,
    borderRadius: 22,
    backgroundColor: colors.white,
    justifyContent: 'center',
    elevation: 4,
  },
  pillText: { fontSize: 14, fontWeight: '600', color: colors.text.primary },
  panel: {
    maxHeight: '62%',
    backgroundColor: colors.white,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: spacing.md,
  },
  panelScroll: { flexGrow: 0, flexShrink: 1 },
  panelContent: { paddingHorizontal: spacing.md, gap: spacing.sm },
  title: { fontSize: 24, fontWeight: '700', letterSpacing: -0.4, color: colors.text.primary },
  help: { fontSize: 15, color: colors.text.secondary },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  smallBtn: {
    minHeight: 52,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
    justifyContent: 'center',
  },
  smallBtnText: { color: colors.white, fontSize: 15, fontWeight: '700' },
  link: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  linkText: { fontSize: 15, color: colors.text.secondary, textDecorationLine: 'underline' },
  coords: { gap: spacing.sm, paddingBottom: spacing.sm },
  input: {
    flex: 1,
    minHeight: 52,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.field,
    fontSize: 15,
    color: colors.text.primary,
  },
  continueBtn: { marginHorizontal: spacing.md, marginTop: spacing.sm, width: 'auto', alignSelf: 'stretch' },
});
