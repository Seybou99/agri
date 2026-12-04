import { parseField } from '../../api/_lib/ndvi';

describe('parseField', () => {
  it('lit la parcelle de Diouman (2 ha, UTM 29N)', () => {
    const f = parseField('12.68390,-7.30696;12.68220,-7.30696;12.68231,-7.30800;12.68403,-7.30788');
    expect(f.epsg).toBe(32629);
    expect(f.areaHa).toBeCloseTo(2.02, 1);
    expect(f.ring[0]).toEqual(f.ring[f.ring.length - 1]);
  });

  it('refuse un champ hors du Mali ou incomplet', () => {
    expect(() => parseField('1,2;3,4')).toThrow(/3 à 30 bornes/);
    expect(() => parseField('48,2;48.1,2;48,2.1')).toThrow(/Mali/);
  });
});
