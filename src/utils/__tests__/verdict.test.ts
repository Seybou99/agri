import { getVerdict } from '../verdict';
import { normalizeSearch } from '../search';

describe('verdict affiché', () => {
  it.each([
    [9, 'Très bon choix', 90],
    [8, 'Très bon choix', 80],
    [7, 'Bon choix', 70],
    [5, 'Possible, avec précautions', 50],
    [4.9, 'Peu adapté', 49],
  ])('note %p → %p (%p %%)', (score, label, percent) => {
    expect(getVerdict(score)).toEqual({ label, percent });
  });

  it('borne le pourcentage entre 0 et 100', () => {
    expect(getVerdict(-3).percent).toBe(0);
    expect(getVerdict(14).percent).toBe(100);
  });
});

describe('normalisation de recherche', () => {
  it('retire accents, majuscules et espaces autour', () => {
    expect(normalizeSearch('  Ségou ')).toBe('segou');
    expect(normalizeSearch('MAÏS')).toBe('mais');
  });
});
