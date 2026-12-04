import {
  isSelfIntersecting,
  parcelFromCorners,
  parseCoordinate,
  polygonArea,
  polygonCentroid,
  splitPastedPair,
  toHectares,
} from '../parcelGeometry';

/** Rectangle de 100 m × 200 m = 2 ha, aux coordonnées UTM typiques du Mali */
const X0 = 600000;
const Y0 = 1400000;
const RECT = [
  { x: X0, y: Y0 },
  { x: X0 + 100, y: Y0 },
  { x: X0 + 100, y: Y0 + 200 },
  { x: X0, y: Y0 + 200 },
];

describe('géométrie de la parcelle', () => {
  it('calcule la surface en m² et en hectares', () => {
    expect(polygonArea(RECT)).toBeCloseTo(20000, 6);
    expect(toHectares(20000)).toBe(2);
    expect(toHectares(20187)).toBe(2.02);
  });

  it('trouve le centre du champ', () => {
    const c = polygonCentroid(RECT);
    expect(c.x).toBeCloseTo(X0 + 50, 6);
    expect(c.y).toBeCloseTo(Y0 + 100, 6);
  });

  it('donne la même surface quel que soit le sens du contour', () => {
    expect(polygonArea([...RECT].reverse())).toBeCloseTo(20000, 6);
  });

  it('remet en ordre des bornes saisies dans le désordre', () => {
    const shuffled = [RECT[0], RECT[2], RECT[1], RECT[3]];
    expect(isSelfIntersecting(shuffled)).toBe(true);
    const parcel = parcelFromCorners(shuffled)!;
    expect(parcel.reordered).toBe(true);
    expect(parcel.areaM2).toBeCloseTo(20000, 6);
  });

  it('garde l’ordre du plan quand le contour est correct', () => {
    const parcel = parcelFromCorners(RECT)!;
    expect(parcel.reordered).toBe(false);
    expect(parcel.corners).toEqual(RECT);
  });

  it('refuse moins de 3 bornes ou des bornes alignées', () => {
    expect(parcelFromCorners(RECT.slice(0, 2))).toBeNull();
    expect(
      parcelFromCorners([
        { x: X0, y: Y0 },
        { x: X0 + 10, y: Y0 },
        { x: X0 + 20, y: Y0 },
      ])
    ).toBeNull();
  });

  it('gère un champ en L (forme non convexe) saisi dans l’ordre', () => {
    const L = [
      { x: X0, y: Y0 },
      { x: X0 + 200, y: Y0 },
      { x: X0 + 200, y: Y0 + 100 },
      { x: X0 + 100, y: Y0 + 100 },
      { x: X0 + 100, y: Y0 + 200 },
      { x: X0, y: Y0 + 200 },
    ];
    const parcel = parcelFromCorners(L)!;
    expect(parcel.reordered).toBe(false);
    expect(parcel.areaM2).toBeCloseTo(30000, 6);
  });
});

describe('saisie des coordonnées', () => {
  it('accepte le zéro de tête, les espaces et la virgule', () => {
    expect(parseCoordinate('0683849')).toBe(683849);
    expect(parseCoordinate('1 402 776,5')).toBe(1402776.5);
  });

  it('sépare une ligne « X Y » collée depuis le plan', () => {
    expect(splitPastedPair('0683849 1402776')).toEqual({ x: '0683849', y: '1402776' });
    expect(splitPastedPair('683849;1402776')).toEqual({ x: '683849', y: '1402776' });
    expect(splitPastedPair('683849')).toBeNull();
    expect(splitPastedPair('A1 683849 1402776')).toBeNull();
  });
});
