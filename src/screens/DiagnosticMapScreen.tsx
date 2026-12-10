// Écran de sélection du terrain — OpenStreetMap (WebView) + 4 modes de localisation

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { communeLandmarks, searchLocalities, type Locality } from '@services/geocoding/localities';
import { LEAFLET_CSS, LEAFLET_JS } from '@services/map/leafletSource';
import { xyToLatLng, type UtmZone } from '@utils/utmToLatLng';
import type { ParcelShape } from '@models/ParcelShape';
import { parcelFromCorners, parseCoordinate, splitPastedPair, toHectares } from '@utils/parcelGeometry';
import { triggerHaptic } from '@utils/haptics';
import { isCovered } from '@utils/coverage';

type CoordMode = 'gps' | 'xy';

const MALI_LAT = 12.6392;
const MALI_LNG = -8.0029;

/**
 * Carte Leaflet intégrée à l'application : elle s'ouvre sans Internet.
 * Sans réseau, le fond OpenStreetMap manque mais les communes restent affichées comme repères,
 * et toucher la carte pose toujours le repère.
 */
const buildMapHtml = (lat: number, lng: number, zoom: number) => `
<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no"/>
  <style>${LEAFLET_CSS}</style>
  <style>
    * { margin:0; padding:0; box-sizing:border-box; }
    html,body,#map { width:100%; height:100%; background:${colors.field}; }
    .pin { width:24px; height:24px; border-radius:50% 50% 50% 0; background:${colors.primary};
      border:3px solid #fff; transform:rotate(-45deg); box-shadow:0 2px 6px rgba(0,0,0,.3); }
    .dot { width:6px; height:6px; margin:-3px 0 0 -3px; border-radius:3px; background:${colors.primary}; opacity:.55; }
    .lm { white-space:nowrap; font:600 11px -apple-system,Roboto,sans-serif; color:${colors.primary};
      text-shadow:0 0 3px #fff,0 0 3px #fff,0 0 3px #fff; margin:-7px 0 0 6px; }
  </style>
  <script>${LEAFLET_JS}</script>
</head>
<body>
  <div id="map"></div>
  <script>
    var post = function (data) { window.ReactNativeWebView.postMessage(JSON.stringify(data)); };
    var map = L.map('map', { zoomControl: false, preferCanvas: true, attributionControl: false }).setView([${lat},${lng}],${zoom});
    // Sources affichées en bas à gauche (les boutons de zoom sont à droite)
    L.control.attribution({ position: 'bottomleft', prefix: false }).addTo(map);
    var online = null;
    function watch(layer) {
      layer.on('tileerror', function () { if (online !== false) { online = false; post({ type: 'tiles', online: false }); } });
      layer.on('tileload', function () { if (online !== true) { online = true; post({ type: 'tiles', online: true }); } });
      return layer;
    }
    var bases = {
      plan: watch(L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19, attribution: '© OpenStreetMap'
      })),
      // Photos satellite Esri : nettes en ville, plus floues dans certaines zones rurales, parfois anciennes
      satellite: watch(L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 19, maxNativeZoom: 18, attribution: 'Images © Esri, Maxar, Earthstar Geographics'
      }))
    };
    var base = bases.plan.addTo(map);
    window.setBase = function (kind) {
      if (!bases[kind] || bases[kind] === base) return;
      map.removeLayer(base);
      base = bases[kind].addTo(map);
      base.bringToBack();
    };

    // Repères : les communes du Mali (points, et leur nom quand on zoome)
    var landmarks = ${JSON.stringify(communeLandmarks())};
    var dotIcon = L.divIcon({ className: '', html: '<div class="dot"></div>', iconSize: [0, 0] });
    landmarks.forEach(function (c) { L.marker([c[1], c[2]], { icon: dotIcon, interactive: false, keyboard: false }).addTo(map); });
    var labels = L.layerGroup().addTo(map);
    function drawLabels() {
      labels.clearLayers();
      if (map.getZoom() < 9) return;
      var bounds = map.getBounds(), shown = 0;
      for (var i = 0; i < landmarks.length && shown < 60; i++) {
        var c = landmarks[i];
        if (!bounds.contains([c[1], c[2]])) continue;
        shown++;
        L.marker([c[1], c[2]], {
          icon: L.divIcon({ className: '', html: '<div class="lm"></div>', iconSize: [0, 0] }),
          interactive: false, keyboard: false
        }).addTo(labels).getElement().firstChild.textContent = c[0];
      }
    }
    map.on('moveend', drawLabels);
    drawLabels();

    var pinIcon = L.divIcon({ className: '', html: '<div class="pin"></div>', iconSize: [24, 24], iconAnchor: [12, 30] });
    var marker = null;
    function setMarker(lat, lng) {
      if (marker) map.removeLayer(marker);
      marker = L.marker([lat, lng], { icon: pinIcon, interactive: false }).addTo(map);
      post({ type: 'marker', lat: lat, lng: lng });
    }
    // Contour de la parcelle tracé à partir des bornes du plan
    var parcelLayer = null;
    window.showParcel = function (corners, lat, lng) {
      if (parcelLayer) map.removeLayer(parcelLayer);
      parcelLayer = L.polygon(corners, {
        color: '${colors.primary}', weight: 3, fillColor: '${colors.accent}', fillOpacity: 0.35, interactive: false
      }).addTo(map);
      map.fitBounds(parcelLayer.getBounds(), { padding: [48, 48], maxZoom: 18 });
      setMarker(lat, lng);
    };
    window.clearParcel = function () {
      if (parcelLayer) { map.removeLayer(parcelLayer); parcelLayer = null; }
    };
    map.on('click', function(e) {
      // Toucher hors du champ tracé : le contour ne correspond plus au repère
      if (parcelLayer && !parcelLayer.getBounds().contains(e.latlng)) {
        window.clearParcel();
        post({ type: 'parcelCleared' });
      }
      setMarker(e.latlng.lat, e.latlng.lng);
    });
    window.goToLocation = function(lat, lng) { map.setView([lat,lng],13); setMarker(lat,lng); };
    // Ouverture sur la position de l'utilisateur, sauf s'il a déjà touché ou déplacé la carte
    var touched = false;
    map.getContainer().addEventListener('touchstart', function () { touched = true; });
    window.centerOnUser = function (lat, lng) {
      if (!touched && !marker && !parcelLayer && map.getZoom() === ${zoom}) map.setView([lat,lng],12);
    };
  </script>
</body>
</html>
`;

export const DiagnosticMapScreen: React.FC = () => {
  const webViewRef = useRef<WebView>(null);
  // Lieu choisi dans la recherche : son nom reste tant que le repère est proche (« any » = position inconnue)
  const anchor = useRef<{ lat: number; lng: number } | 'any' | null>(null);
  const [marker, setMarker]         = useState<{ lat: number; lng: number } | null>(null);
  const [showCoords, setShowCoords] = useState(false);
  const [coordMode, setCoordMode]   = useState<CoordMode>('gps');
  const [placeName, setPlaceName]   = useState<string | undefined>();
  const [mapReady, setMapReady]     = useState(false);
  /** Fond de carte indisponible (pas de réseau) */
  const [tilesOffline, setTilesOffline] = useState(false);
  // Construite une seule fois : la page contient Leaflet et les communes (environ 200 Ko)
  const mapSource = useMemo(() => ({ html: buildMapHtml(MALI_LAT, MALI_LNG, 6) }), []);

  // Lieu
  const [searchQuery, setSearchQuery] = useState('');
  const [loadingGeo, setLoadingGeo]   = useState(false);

  // Position GPS
  const [loadingPos, setLoadingPos] = useState(false);

  // Lat/Long manuel
  const [latInput, setLatInput] = useState('');
  const [lngInput, setLngInput] = useState('');

  // X/Y UTM
  // Bornes du plan (A1, A2…) : une seule = un point, trois ou plus = le contour du champ
  const [bornes, setBornes]     = useState<{ x: string; y: string }[]>([{ x: '', y: '' }]);
  /** Parcelle tracée à partir des bornes */
  const [parcel, setParcel]     = useState<(ParcelShape & { count: number }) | null>(null);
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

  const [satellite, setSatellite] = useState(false);
  const toggleSatellite = useCallback(() => {
    triggerHaptic();
    setSatellite((on) => {
      webViewRef.current?.injectJavaScript(`window.setBase('${on ? 'plan' : 'satellite'}'); true;`);
      return !on;
    });
  }, []);

  const zoom = useCallback((direction: 'in' | 'out') => {
    triggerHaptic();
    webViewRef.current?.injectJavaScript(`map.${direction === 'in' ? 'zoomIn' : 'zoomOut'}(); true;`);
  }, []);

  const clearParcel = useCallback(() => {
    setParcel(null);
    webViewRef.current?.injectJavaScript('window.clearParcel(); true;');
  }, []);

  const onMapMessage = useCallback((e: { nativeEvent: { data: string } }) => {
    try {
      const msg = JSON.parse(e.nativeEvent.data);
      if (msg.type === 'tiles') {
        setTilesOffline(!msg.online);
        return;
      }
      if (msg.type === 'parcelCleared') {
        setParcel(null);
        return;
      }
      const { lat, lng } = msg;
      setMarker({ lat, lng });
      // Un repère posé loin du lieu cherché ne garde pas son nom (≈ 15 km)
      const a = anchor.current;
      const near = a === 'any' || (a != null && Math.hypot(a.lat - lat, a.lng - lng) < 0.14);
      if (!near) {
        anchor.current = null;
        setPlaceName(undefined);
      }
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
      clearParcel();
      setPlaceName(undefined);
      anchor.current = null;
      setMarker({ lat: latitude, lng: longitude });
      moveMapTo(latitude, longitude);
    } catch {
      Alert.alert('Erreur', 'Impossible d\'obtenir votre position.');
    } finally {
      setLoadingPos(false);
    }
  }, [moveMapTo, clearParcel]);

  // La carte s'ouvre là où se trouve l'utilisateur ; sans autorisation ou sans position, sur le Mali
  useEffect(() => {
    if (!mapReady) return;
    let cancelled = false;
    (async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') return;
        const loc =
          (await Location.getLastKnownPositionAsync()) ??
          (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low }));
        if (cancelled) return;
        const { latitude, longitude } = loc.coords;
        webViewRef.current?.injectJavaScript(`window.centerOnUser(${latitude},${longitude}); true;`);
      } catch {
        // Position introuvable : la carte reste sur le Mali
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [mapReady]);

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
        anchor.current = { lat: result.lat, lng: result.lng };
        setSearchQuery('');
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

  const suggestions = useMemo(() => searchLocalities(searchQuery), [searchQuery]);
  const searching = searchQuery.trim().length >= 2;

  const selectLocality = useCallback(
    (place: Locality) => {
      Keyboard.dismiss();
      triggerHaptic();
      clearParcel();
      setSearchQuery('');
      const label = place.isCommune ? place.name : `${place.name}, ${place.commune}`;
      setPlaceName(label);

      if (place.position && !place.isCommune) {
        anchor.current = place.position;
        setMarker(place.position);
        moveMapTo(place.position.lat, place.position.lng);
        return;
      }

      // Commune ou village sans position : on montre la zone, l'agriculteur touche son champ
      const commune = place.isCommune ? place.position : place.communeCentre;
      const zone = commune ?? place.cercleCentre;
      if (commune && !place.isCommune) {
        // Repère provisoire au centre de la commune : utilisable tel quel, à préciser si possible
        anchor.current = 'any';
        setMarker(commune);
        webViewRef.current?.injectJavaScript(
          `map.setView([${commune.lat},${commune.lng}],12); setMarker(${commune.lat},${commune.lng}); true;`
        );
        Alert.alert(
          'Position approchée',
          `La position exacte de ${place.name} n’est pas connue. Le repère est au centre de la commune de ${place.commune}. Touchez votre champ sur la carte pour le préciser.`
        );
        return;
      }
      anchor.current = zone ?? 'any';
      setMarker(null);
      const view = zone ? `map.setView([${zone.lat},${zone.lng}],${commune ? 12 : 10});` : '';
      webViewRef.current?.injectJavaScript(
        `if(marker){map.removeLayer(marker);marker=null;} ${view} true;`
      );
      if (!commune) {
        Alert.alert(
          'Position à préciser',
          zone
            ? `La position de ${place.isCommune ? 'la commune de ' : ''}${place.name} n’est pas connue. La carte montre le cercle de ${place.cercle} : touchez votre champ, ou utilisez votre position.`
            : `La position de ${place.name} n’est pas connue. Utilisez votre position, ou zoomez sur la carte et touchez votre champ.`
        );
      }
    },
    [moveMapTo, clearParcel]
  );

  const applyGps = useCallback(() => {
    const lat = parseFloat(latInput.replace(',', '.').trim());
    const lng = parseFloat(lngInput.replace(',', '.').trim());
    if (Number.isNaN(lat) || Number.isNaN(lng)) {
      Alert.alert('Invalide', 'Entrez une latitude et longitude valides (ex. 12.64 et -8.00).');
      return;
    }
    clearParcel();
    setMarker({ lat, lng });
    moveMapTo(lat, lng);
  }, [latInput, lngInput, moveMapTo, clearParcel]);

  const updateBorne = useCallback((index: number, field: 'x' | 'y', text: string) => {
    // « 0683849 1402776 » collé dans une case : X et Y sont séparés
    const pair = splitPastedPair(text);
    setBornes((list) =>
      list.map((b, i) => (i !== index ? b : pair ?? { ...b, [field]: text }))
    );
  }, []);

  const addBorne = useCallback(() => {
    triggerHaptic();
    setBornes((list) => [...list, { x: '', y: '' }]);
  }, []);

  const removeBorne = useCallback((index: number) => {
    triggerHaptic();
    setBornes((list) => list.filter((_, i) => i !== index));
  }, []);

  const applyXy = useCallback(() => {
    const filled = bornes.filter((b) => b.x.trim() || b.y.trim());
    const points = filled.map((b) => ({ x: parseCoordinate(b.x), y: parseCoordinate(b.y) }));
    if (!points.length || points.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y))) {
      Alert.alert('Invalide', 'Entrez X et Y pour chaque borne (ex. 683849 et 1402776).');
      return;
    }
    if (points.length === 2) {
      Alert.alert('Une borne de plus', 'Avec 2 bornes, le champ ne peut pas être tracé. Ajoutez au moins une 3e borne, ou n’en gardez qu’une.');
      return;
    }
    const outOfMali = (p: { lat: number; lng: number }) => !isCovered(p.lat, p.lng);
    const wrongZone = () =>
      Alert.alert(
        'Hors du Mali',
        `Ces coordonnées tombent hors du Mali. Vérifiez X, Y et la zone : essayez la zone ${utmZone === 29 ? '30N' : '29N'}.`
      );

    if (points.length === 1) {
      const result = xyToLatLng(points[0].x, points[0].y, utmZone);
      if (!result) {
        Alert.alert('Conversion impossible', 'Vérifiez X, Y et la zone UTM.');
        return;
      }
      if (outOfMali(result)) return wrongZone();
      clearParcel();
      setMarker(result);
      moveMapTo(result.lat, result.lng);
      return;
    }

    const shape = parcelFromCorners(points);
    if (!shape) {
      Alert.alert('Contour impossible', 'Les bornes sont alignées ou au même endroit. Vérifiez X et Y.');
      return;
    }
    const corners = shape.corners.map((c) => xyToLatLng(c.x, c.y, utmZone));
    const centre = xyToLatLng(shape.centre.x, shape.centre.y, utmZone);
    if (!centre || corners.some((c) => !c)) {
      Alert.alert('Conversion impossible', 'Vérifiez X, Y et la zone UTM.');
      return;
    }
    if (outOfMali(centre)) return wrongZone();

    Keyboard.dismiss();
    triggerHaptic();
    const latLngs = corners.map((c) => [c!.lat, c!.lng]);
    webViewRef.current?.injectJavaScript(
      `window.showParcel(${JSON.stringify(latLngs)}, ${centre.lat}, ${centre.lng}); true;`
    );
    anchor.current = null;
    setMarker(centre);
    setParcel({
      areaHa: toHectares(shape.areaM2),
      count: points.length,
      corners: corners.map((c) => ({ lat: c!.lat, lng: c!.lng })),
      plan: shape.corners,
      utmZone,
    });
    if (shape.reordered) {
      Alert.alert(
        'Bornes remises dans l’ordre',
        'Le contour se croisait : les bornes ont été rangées autour du champ. Vérifiez sur la carte que la forme correspond au plan.'
      );
    }
  }, [bornes, utmZone, moveMapTo, clearParcel]);

  const goToConfig = useCallback(() => {
    if (!marker) {
      Alert.alert('Emplacement requis', 'Sélectionnez une parcelle sur la carte.');
      return;
    }
    triggerHaptic();
    // Hors zone, pas de choix de cultures maliennes : directement la page météo et photos
    getRootStack()?.navigate(isCovered(marker.lat, marker.lng) ? 'DiagnosticConfig' : 'FieldReport', {
      lat: marker.lat,
      lng: marker.lng,
      locationName: placeName,
      surfaceHa: parcel?.areaHa,
      parcelShape: parcel
        ? { corners: parcel.corners, plan: parcel.plan, utmZone: parcel.utmZone, areaHa: parcel.areaHa }
        : undefined,
    });
  }, [marker, placeName, parcel, getRootStack]);

  // Dans l'onglet, la barre flottante recouvre le bas de l'écran
  const tabSpace = useTabBarSpace();
  const inTab = navigation.getState()?.type === 'tab';
  const bottomSpace = inTab && tabSpace > 0 ? tabSpace + spacing.sm : Math.max(insets.bottom, spacing.md);

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.mapContainer}>
        <WebView
          ref={webViewRef}
          source={mapSource}
          style={styles.map}
          onMessage={onMapMessage}
          onLoad={() => setMapReady(true)}
          javaScriptEnabled
          domStorageEnabled
          // Les gestes (pincer, glisser) vont à la carte, pas au défilement de la page
          scrollEnabled={false}
          bounces={false}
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

        <PressableScale
          style={styles.baseBtn}
          onPress={toggleSatellite}
          disabled={!mapReady}
          accessibilityRole="switch"
          accessibilityState={{ checked: satellite }}
          accessibilityLabel="Vue satellite"
        >
          <Text style={styles.baseBtnText}>{satellite ? 'Plan' : 'Satellite'}</Text>
        </PressableScale>

        <View style={styles.zoomControls}>
          <PressableScale style={styles.zoomBtn} onPress={() => zoom('in')} disabled={!mapReady} accessibilityLabel="Zoomer">
            <Icon name="plus" strokeWidth={2.5} />
          </PressableScale>
          <View style={styles.zoomDivider} />
          <PressableScale style={styles.zoomBtn} onPress={() => zoom('out')} disabled={!mapReady} accessibilityLabel="Dézoomer">
            <Icon name="minus" strokeWidth={2.5} />
          </PressableScale>
        </View>

        {tilesOffline && (
          <View style={[styles.offline, { top: insets.top + spacing.sm + 52 }]} pointerEvents="none">
            <Text style={styles.offlineText}>
              Sans réseau, le fond de carte manque. Les points sont les communes : touchez votre champ ou
              utilisez votre position.
            </Text>
          </View>
        )}
      </View>

      <View style={[styles.panel, searching && styles.panelSearching, { paddingBottom: bottomSpace }]}>
        <ScrollView
          style={styles.panelScroll}
          contentContainerStyle={styles.panelContent}
          keyboardShouldPersistTaps="handled"
          bounces={false}
        >
          <Text style={styles.title}>Où est votre champ ?</Text>
          <Text style={styles.help}>
            {marker && !isCovered(marker.lat, marker.lng)
              ? 'Zone pas encore couverte : météo et photos seulement, sans analyse du sol ni conseils.'
              : parcel
              ? `Champ de ${String(parcel.areaHa).replace('.', ',')} ha tracé avec ${parcel.count} bornes · repère au centre`
              : marker
                ? `Repère posé : ${placeName ?? `${marker.lat.toFixed(4)}, ${marker.lng.toFixed(4)}`}`
                : 'Touchez la carte pour poser le repère.'}
          </Text>

          <View style={styles.row}>
            <SearchField
              style={styles.flex}
              value={searchQuery}
              onChangeText={setSearchQuery}
              onSubmitEditing={() => (suggestions.length ? Keyboard.dismiss() : searchPlace())}
              placeholder="Village, quartier ou commune"
            />
            {loadingGeo && <ActivityIndicator color={colors.primary} />}
          </View>

          {searching ? (
            <>
              <View style={styles.results}>
                {suggestions.map((place) => (
                  <PressableScale
                    key={place.id}
                    style={styles.result}
                    scaleTo={0.99}
                    onPress={() => selectLocality(place)}
                    disabled={!mapReady}
                  >
                    <Text style={styles.resultName}>{place.name}</Text>
                    <Text style={styles.resultMeta}>
                      {place.isCommune ? 'Commune' : `Commune de ${place.commune}`} · {place.region}
                      {!place.isCommune && !place.position ? ' · à placer sur la carte' : ''}
                    </Text>
                  </PressableScale>
                ))}
                <PressableScale style={styles.result} onPress={searchPlace}>
                  <Text style={styles.resultMeta}>
                    {suggestions.length ? 'Pas dans la liste ?' : 'Aucune localité trouvée.'} Chercher « {searchQuery.trim()} » en ligne
                  </Text>
                </PressableScale>
              </View>
              <Text style={styles.source}>Localités : RGPH5 (INSTAT) · Positions : GeoNames, OpenStreetMap</Text>
            </>
          ) : (
            <>
              <Button
                title="Utiliser ma position"
                variant="outline"
                onPress={goToMyPosition}
                loading={loadingPos}
                disabled={!mapReady}
                fullWidth
              />
              <PressableScale style={styles.link} onPress={() => setShowCoords((v) => !v)}>
                <Text style={styles.linkText}>{showCoords ? 'Masquer les coordonnées' : "J'ai des coordonnées"}</Text>
              </PressableScale>
            </>
          )}

          {showCoords && !searching && (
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
              {coordMode === 'gps' ? (
                <View style={styles.row}>
                  <TextInput
                    style={styles.input}
                    value={latInput}
                    onChangeText={setLatInput}
                    placeholder="Latitude (12.6392)"
                    placeholderTextColor={colors.gray[600]}
                    keyboardType="numbers-and-punctuation"
                  />
                  <TextInput
                    style={styles.input}
                    value={lngInput}
                    onChangeText={setLngInput}
                    placeholder="Longitude (-8.00)"
                    placeholderTextColor={colors.gray[600]}
                    keyboardType="numbers-and-punctuation"
                  />
                </View>
              ) : (
                <>
                  <Text style={styles.coordsHelp}>
                    Recopiez les « Données GPS » du plan. Une borne place le repère ; trois bornes ou plus
                    tracent le champ et calculent sa surface.
                  </Text>
                  {bornes.map((b, i) => (
                    <View key={i} style={styles.row}>
                      <Text style={styles.borneLabel}>A{i + 1}</Text>
                      <TextInput
                        style={styles.input}
                        value={b.x}
                        onChangeText={(t) => updateBorne(i, 'x', t)}
                        placeholder="X (Est)"
                        placeholderTextColor={colors.gray[600]}
                        keyboardType="numbers-and-punctuation"
                        accessibilityLabel={`Borne A${i + 1}, X`}
                      />
                      <TextInput
                        style={styles.input}
                        value={b.y}
                        onChangeText={(t) => updateBorne(i, 'y', t)}
                        placeholder="Y (Nord)"
                        placeholderTextColor={colors.gray[600]}
                        keyboardType="numbers-and-punctuation"
                        accessibilityLabel={`Borne A${i + 1}, Y`}
                      />
                      {bornes.length > 1 && (
                        <PressableScale
                          style={styles.removeBorne}
                          onPress={() => removeBorne(i)}
                          accessibilityLabel={`Retirer la borne A${i + 1}`}
                        >
                          <Icon name="close" size={18} color={colors.text.secondary} />
                        </PressableScale>
                      )}
                    </View>
                  ))}
                  {bornes.length < 20 && (
                    <PressableScale style={styles.link} onPress={addBorne}>
                      <Text style={styles.linkText}>Ajouter une borne</Text>
                    </PressableScale>
                  )}
                </>
              )}
              <Button
                title={coordMode === 'xy' && bornes.filter((b) => b.x.trim()).length >= 3 ? 'Tracer le champ' : 'Placer sur la carte'}
                variant="outline"
                onPress={() => {
                  setPlaceName(undefined);
                  if (coordMode === 'gps') applyGps();
                  else applyXy();
                }}
                disabled={
                  coordMode === 'gps'
                    ? !latInput.trim() || !lngInput.trim()
                    : !bornes.some((b) => b.x.trim() && b.y.trim())
                }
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
  baseBtn: {
    position: 'absolute',
    right: spacing.md,
    bottom: spacing.lg + 97 + spacing.sm,
    minWidth: 48,
    height: 40,
    paddingHorizontal: spacing.md,
    borderRadius: 20,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  baseBtnText: { fontSize: 15, fontWeight: '600', color: colors.primary },
  zoomControls: {
    position: 'absolute',
    right: spacing.md,
    bottom: spacing.lg,
    width: 48,
    backgroundColor: colors.white,
    borderRadius: radius.md,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  zoomBtn: { height: 48, alignItems: 'center', justifyContent: 'center' },
  zoomDivider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.line, marginHorizontal: spacing.sm },
  offline: {
    position: 'absolute',
    left: spacing.md,
    right: spacing.md,
    backgroundColor: colors.white,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  offlineText: { fontSize: 14, lineHeight: 19, color: colors.text.primary },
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
  panelSearching: { maxHeight: '85%' },
  results: { borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, overflow: 'hidden' },
  result: {
    minHeight: 56,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  resultName: { fontSize: 16, fontWeight: '700', color: colors.text.primary },
  resultMeta: { fontSize: 13, color: colors.text.secondary },
  source: { fontSize: 11, color: colors.text.secondary, textAlign: 'center' },
  panelScroll: { flexGrow: 0, flexShrink: 1 },
  panelContent: { paddingHorizontal: spacing.md, gap: spacing.sm },
  title: { fontSize: 24, fontWeight: '700', letterSpacing: -0.4, color: colors.text.primary },
  help: { fontSize: 15, color: colors.text.secondary },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  link: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  linkText: { fontSize: 15, color: colors.text.secondary, textDecorationLine: 'underline' },
  coords: { gap: spacing.sm, paddingBottom: spacing.sm },
  coordsHelp: { fontSize: 14, lineHeight: 19, color: colors.text.secondary },
  borneLabel: { width: 26, fontSize: 15, fontWeight: '600', color: colors.text.secondary },
  removeBorne: { width: 36, height: 44, alignItems: 'center', justifyContent: 'center' },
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
