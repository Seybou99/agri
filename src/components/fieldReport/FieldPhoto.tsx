/**
 * Photo aérienne du champ avec son contour. Sa date de prise de vue n'est pas connue :
 * elle montre le terrain (arbres, chemins, limites), pas l'état actuel des cultures.
 */
import React, { useMemo, useState } from 'react';
import { Image, LayoutChangeEvent, StyleSheet, Text, View } from 'react-native';
import Svg, { Polygon } from 'react-native-svg';
import { colors, radius } from '@theme';
import type { ParcelShape } from '@models/ParcelShape';
import { aerialView } from '@utils/aerialTiles';

const HEIGHT = 220;

export const FieldPhoto: React.FC<{ shape: ParcelShape }> = ({ shape }) => {
  const [width, setWidth] = useState(0);
  const [failed, setFailed] = useState(false);
  const onLayout = (e: LayoutChangeEvent) => setWidth(Math.round(e.nativeEvent.layout.width));
  const view = useMemo(() => (width ? aerialView(shape.corners, width, HEIGHT) : null), [shape, width]);

  return (
    <View
      onLayout={onLayout}
      style={styles.frame}
      accessible
      accessibilityLabel="Photo aérienne du champ avec son contour"
    >
      {view?.tiles.map((t) => (
        <Image
          key={t.key}
          source={{ uri: t.url }}
          // +0,5 : évite un filet entre deux tuiles
          style={{ position: 'absolute', left: t.left, top: t.top, width: t.size + 0.5, height: t.size + 0.5 }}
          fadeDuration={0}
          onError={() => setFailed(true)}
        />
      ))}
      {view && (
        <Svg width={width} height={HEIGHT} style={StyleSheet.absoluteFill}>
          <Polygon points={view.outline} fill="none" stroke={colors.accent} strokeWidth={2.5} strokeLinejoin="round" />
        </Svg>
      )}
      {failed && <Text style={styles.failed}>Photo non chargée : il faut une connexion Internet.</Text>}
    </View>
  );
};

const styles = StyleSheet.create({
  frame: { height: HEIGHT, borderRadius: radius.sm, overflow: 'hidden', backgroundColor: colors.gray[200] },
  failed: {
    position: 'absolute',
    left: 8,
    right: 8,
    bottom: 8,
    padding: 8,
    borderRadius: 8,
    overflow: 'hidden',
    fontSize: 13,
    textAlign: 'center',
    backgroundColor: colors.white,
    color: colors.text.primary,
  },
});
