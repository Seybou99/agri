import { aerialView } from '../aerialTiles';

const diouman = [
  { lat: 12.6839, lng: -7.30696 },
  { lat: 12.6822, lng: -7.30696 },
  { lat: 12.68231, lng: -7.308 },
  { lat: 12.68403, lng: -7.30788 },
];

describe('aerialView', () => {
  it('place le contour entier dans le cadre', () => {
    const v = aerialView(diouman, 330, 220);
    expect(v.zoom).toBe(17);
    for (const pair of v.outline.split(' ')) {
      const [x, y] = pair.split(',').map(Number);
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(330);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(220);
    }
    expect(v.tiles.length).toBeGreaterThan(0);
    expect(v.tiles.length).toBeLessThan(16);
  });

  it('dézoome pour un très grand champ', () => {
    const big = [
      { lat: 12.7, lng: -7.32 },
      { lat: 12.68, lng: -7.32 },
      { lat: 12.68, lng: -7.3 },
    ];
    expect(aerialView(big, 330, 220).zoom).toBeLessThan(17);
  });
});
