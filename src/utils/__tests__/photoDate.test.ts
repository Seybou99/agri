import { parseExifDate, photoDateLabel } from '../photoDate';

describe('photoDate', () => {
  it('lit une date EXIF', () => {
    expect(parseExifDate('2026:12:03 14:05:11')).toBe(new Date(2026, 11, 3, 14, 5, 11).getTime());
  });

  it('refuse une date absente ou invalide', () => {
    expect(parseExifDate(undefined)).toBeNull();
    expect(parseExifDate('0000:00:00 00:00:00')).toBeNull();
  });

  it('dit quand la date de prise de vue est inconnue', () => {
    const added = new Date(2026, 11, 1).getTime();
    expect(photoDateLabel(null, added)).toBe('Date inconnue, ajoutée le 1er décembre 2026');
  });
});
