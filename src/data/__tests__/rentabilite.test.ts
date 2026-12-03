import { formatCfa, getCropProfit } from '../rentabiliteMali';
import { CALENDAR_CATEGORIES_MALI } from '../calendarGuideMali';

describe('revenu brut indicatif', () => {
  it('calcule rendement × prix pour le mil (valeurs sourcées)', () => {
    const mil = getCropProfit('mil')!;
    expect(mil.min).toBe(0.96 * 1000 * 215);
    expect(mil.verified).toBe(true);
  });

  it('marque « à confirmer » une valeur sans source', () => {
    expect(getCropProfit('sorgho')!.verified).toBe(false);
  });

  it('renvoie null pour une culture inconnue', () => {
    expect(getCropProfit('culture-inexistante')).toBeNull();
  });

  it('arrondit au millier de F CFA', () => {
    expect(formatCfa(206_400)).toMatch(/^206\s000 F CFA$/);
  });
});

const MOIS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];

describe('calendrier cultural', () => {
  const etapes = CALENDAR_CATEGORIES_MALI.flatMap((c) =>
    c.cultures.flatMap((culture) => culture.etapes.map((e) => ({ culture: culture.id, ...e })))
  );

  it('chaque culture a au moins une étape', () => {
    for (const c of CALENDAR_CATEGORIES_MALI.flatMap((cat) => cat.cultures)) {
      expect(c.etapes.length).toBeGreaterThan(0);
    }
  });

  it('n’utilise que des noms de mois valides (ou « toute l’année »)', () => {
    for (const e of etapes) {
      const ok = (m: string) => m === '' || MOIS.includes(m) || /^Toute l/.test(m);
      expect({ culture: e.culture, phase: e.phase, debut: ok(e.debut), fin: ok(e.fin) }).toEqual({
        culture: e.culture,
        phase: e.phase,
        debut: true,
        fin: true,
      });
    }
  });
});
