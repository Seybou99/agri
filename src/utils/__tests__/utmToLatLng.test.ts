import { xyToLatLng } from '../utmToLatLng';

describe('conversion X/Y (UTM) → latitude/longitude', () => {
  it('place l’exemple du plan cadastral dans la région de Bamako (zone 29N)', () => {
    const p = xyToLatLng(683849, 1402776, 29)!;
    expect(p.lat).toBeGreaterThan(12.5);
    expect(p.lat).toBeLessThan(12.8);
    expect(p.lng).toBeGreaterThan(-7.5);
    expect(p.lng).toBeLessThan(-7.1);
  });

  it('décale la longitude de 6° entre la zone 29 et la zone 30', () => {
    const a = xyToLatLng(500000, 1500000, 29)!;
    const b = xyToLatLng(500000, 1500000, 30)!;
    expect(b.lng - a.lng).toBeCloseTo(6, 5);
  });

  it('renvoie null pour des coordonnées impossibles', () => {
    expect(xyToLatLng(-5, 1402776, 29)).toBeNull();
  });
});
