import { communeLandmarks, searchLocalities } from '../localities';

/** Le Mali tient dans ce rectangle (avec une petite marge) */
const inMali = (lat: number, lng: number) => lat > 10 && lat < 25.5 && lng > -12.5 && lng < 4.5;

describe('recherche hors ligne des localités (RGPH5)', () => {
  it('trouve une commune par son nom exact, en premier', () => {
    const [first] = searchLocalities('Kati');
    expect(first.name).toBe('KATI');
    expect(first.isCommune).toBe(true);
    expect(first.position).toBeDefined();
  });

  it('ignore accents et majuscules', () => {
    expect(searchLocalities('Ouéléssébougou')[0].name).toBe('OUELESSEBOUGOU');
  });

  it('rapproche les orthographes voisines (w/ou, doubles lettres)', () => {
    const names = searchLocalities('Welesebugu').map((p) => p.name);
    expect(names).toContain('OUELESSEBOUGOU');
  });

  it('ne cherche pas avant deux lettres et respecte la limite', () => {
    expect(searchLocalities('k')).toEqual([]);
    expect(searchLocalities('ba', 5).length).toBeLessThanOrEqual(5);
  });

  it('donne le centre du cercle quand la commune n’est pas placée', () => {
    const place = searchLocalities('Kouniakary').find((p) => p.isCommune);
    expect(place).toBeDefined();
    expect(place!.position).toBeUndefined();
    expect(place!.cercle).toBe('SEGALA');
    expect(place!.cercleCentre).toBeDefined();
    expect(inMali(place!.cercleCentre!.lat, place!.cercleCentre!.lng)).toBe(true);
  });

  it('fournit les repères de la carte hors ligne, tous situés au Mali', () => {
    const landmarks = communeLandmarks();
    expect(landmarks.length).toBeGreaterThan(600);
    for (const [name, lat, lng] of landmarks) {
      expect(name).toBeTruthy();
      expect(inMali(lat, lng)).toBe(true);
    }
  });
});
