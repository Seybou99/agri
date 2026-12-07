import { lastYearAt, ndviLabel, polyParam, recentTrend, trendNotice, type NdviPoint } from '../ndviApi';

const pt = (date: string, mean: number): NdviPoint => ({ date, mean, min: mean, max: mean, clear: 1 });

describe('ndviApi', () => {
  it('lit la verdure en mots simples', () => {
    expect(ndviLabel(0.1).label).toBe('Sol nu');
    expect(ndviLabel(0.3).label).toBe('Végétation faible');
    expect(ndviLabel(0.5).label).toBe('Végétation moyenne');
    expect(ndviLabel(0.7).label).toBe('Végétation dense');
  });

  it('repère une baisse récente', () => {
    const pts = [pt('2026-08-01', 0.6), pt('2026-08-06', 0.6), pt('2026-08-11', 0.6), pt('2026-08-16', 0.4), pt('2026-08-21', 0.4)];
    expect(recentTrend(pts)).toBeCloseTo(-1 / 3, 2);
    expect(recentTrend(pts.slice(0, 3))).toBeNull();
  });

  it("retrouve la valeur de l'an dernier à ±10 jours", () => {
    const last = [pt('2025-08-15', 0.55), pt('2025-06-01', 0.2)];
    expect(lastYearAt(last, '2026-08-20')).toBe(0.55);
    expect(lastYearAt(last, '2026-10-20')).toBeNull();
  });

  it('encode le champ de façon stable', () => {
    const shape = { corners: [{ lat: 12.683904, lng: -7.306961 }, { lat: 12.6822, lng: -7.30696 }, { lat: 12.68231, lng: -7.308 }], areaHa: 2 };
    expect(polyParam(shape)).toBe('12.68390,-7.30696;12.68220,-7.30696;12.68231,-7.30800');
  });
});

describe('trendNotice', () => {
  it('rassure en saison sèche et alerte pendant les cultures ou en irrigué', () => {
    expect(trendNotice(-0.16, '2026-12-02')?.tone).toBe('info');
    expect(trendNotice(-0.16, '2026-08-02')?.tone).toBe('alert');
    expect(trendNotice(-0.16, '2026-12-02', true)?.tone).toBe('alert');
    expect(trendNotice(-0.05, '2026-08-02')).toBeNull();
    expect(trendNotice(null, '2026-08-02')).toBeNull();
  });
});
