/**
 * Dessin du champ tracé avec les bornes du plan : contour, bornes A1…, longueur des côtés, nord.
 */
import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet, LayoutChangeEvent } from 'react-native';
import Svg, { Circle, G, Path, Polygon, Rect, Text as SvgText } from 'react-native-svg';
import { colors } from '@theme';
import type { ParcelShape } from '@models/ParcelShape';
import { shapeInMeters } from '@utils/parcelGeometry';

const HEIGHT = 220;
const PAD = 48;

const fr = (n: number, digits: number) => n.toFixed(digits).replace('.', ',');

export const ParcelShapeSketch: React.FC<{ shape: ParcelShape }> = ({ shape }) => {
  const [width, setWidth] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setWidth(Math.round(e.nativeEvent.layout.width));

  const drawing = useMemo(() => {
    if (!width) return null;
    const pts = shapeInMeters(shape);
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    const spanX = Math.max(...xs) - minX || 1;
    const spanY = Math.max(...ys) - minY || 1;
    const scale = Math.min((width - 2 * PAD) / spanX, (HEIGHT - 2 * PAD) / spanY);
    const ox = (width - spanX * scale) / 2;
    const oy = (HEIGHT - spanY * scale) / 2;
    // Nord en haut
    const P = pts.map((p) => ({ x: ox + (p.x - minX) * scale, y: HEIGHT - (oy + (p.y - minY) * scale) }));
    const cx = P.reduce((s, p) => s + p.x, 0) / P.length;
    const cy = P.reduce((s, p) => s + p.y, 0) / P.length;
    const out = (x: number, y: number) => {
      const len = Math.hypot(x - cx, y - cy) || 1;
      return { nx: (x - cx) / len, ny: (y - cy) / len };
    };
    return {
      points: P.map((p) => `${p.x},${p.y}`).join(' '),
      corners: P.map((p, i) => ({ ...p, ...out(p.x, p.y), label: `A${i + 1}` })),
      sides: P.map((a, i) => {
        const b = P[(i + 1) % P.length];
        const meters = Math.hypot(pts[i].x - pts[(i + 1) % pts.length].x, pts[i].y - pts[(i + 1) % pts.length].y);
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        return { x: mx, y: my, ...out(mx, my), text: `${fr(meters, 0)} m` };
      }),
      cx,
      cy,
    };
  }, [shape, width]);

  return (
    <View style={styles.sketch} onLayout={onLayout} accessibilityLabel={`Champ tracé de ${fr(shape.areaHa, 2)} hectares, ${shape.corners.length} bornes`}>
      {drawing && (
        <Svg width={width} height={HEIGHT}>
          <Rect x={0} y={0} width={width} height={HEIGHT} rx={16} fill={colors.field} />
          <Polygon points={drawing.points} fill={colors.accent} fillOpacity={0.45} stroke={colors.primary} strokeWidth={2} />
          {drawing.sides.map((s, i) => (
            <SvgText
              key={`s${i}`}
              x={s.x + s.nx * 8}
              y={s.y + s.ny * 10 + 4}
              fontSize={11}
              fill={colors.text.secondary}
              textAnchor={s.nx > 0.5 ? 'start' : s.nx < -0.5 ? 'end' : 'middle'}
            >
              {s.text}
            </SvgText>
          ))}
          {drawing.corners.map((c) => (
            <G key={c.label}>
              <Circle cx={c.x} cy={c.y} r={4} fill={colors.primary} />
              <SvgText x={c.x + c.nx * 14} y={c.y + c.ny * 14 + 4} fontSize={11} fontWeight="700" fill={colors.primary} textAnchor="middle">
                {c.label}
              </SvgText>
            </G>
          ))}
          <SvgText x={drawing.cx} y={drawing.cy + 6} fontSize={17} fontWeight="700" fill={colors.primary} textAnchor="middle">
            {fr(shape.areaHa, 2)} ha
          </SvgText>
          <G x={width - 24} y={16}>
            <Path d="M0 0 L7 18 L0 13 L-7 18 Z" fill={colors.primary} />
            <SvgText x={0} y={31} fontSize={11} fontWeight="700" fill={colors.primary} textAnchor="middle">
              N
            </SvgText>
          </G>
        </Svg>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  sketch: { height: HEIGHT, alignSelf: 'stretch' },
});
