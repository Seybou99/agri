import { sowingAdvice, type RainData } from '../sowingAdvice';

/** 14 jours passés finissant le 2026-07-14, puis 7 jours de prévision */
function make(past: number[], forecast: number[]): RainData {
  const day = (offset: number) => new Date(Date.UTC(2026, 6, 14 + offset)).toISOString().slice(0, 10);
  return {
    past: past.map((mm, i) => ({ date: day(i - past.length + 1), mm })),
    forecast: forecast.map((mm, i) => ({ date: day(i + 1), mm })),
    fetchedAt: 0,
  };
}
const TODAY = '2026-07-14';
const SOUTH = 12.68;
const zeros = (n: number) => Array(n).fill(0);

describe('sowingAdvice', () => {
  it('conseille de semer après 20 mm récents et une semaine pluvieuse', () => {
    const a = sowingAdvice(make([...zeros(11), 12, 10, 0], [0, 5, 0, 8, 0, 0, 3]), TODAY, SOUTH);
    expect(a.status).toBe('sow');
    expect(a.best3Mm).toBe(22);
    expect(a.daysSinceRain).toBe(1);
  });

  it('signale un faux départ si la semaine suivante est sèche', () => {
    const a = sowingAdvice(make([...zeros(12), 25, 0], zeros(7)), TODAY, SOUTH);
    expect(a.status).toBe('false-start');
  });

  it('demande d’attendre si la pluie est insuffisante', () => {
    const a = sowingAdvice(make([...zeros(12), 8, 6], [2, 0, 0, 0, 0, 0, 0]), TODAY, SOUTH);
    expect(a.status).toBe('too-dry');
  });

  it('demande d’attendre si le sol a séché depuis la bonne pluie', () => {
    const a = sowingAdvice(make([...zeros(5), 30, ...zeros(8)], [0, 0, 10, 0, 0, 0, 0]), TODAY, SOUTH);
    expect(a.status).toBe('dried');
  });

  it('hors saison en décembre sans pluie', () => {
    const dec: RainData = { past: [{ date: '2026-12-04', mm: 0 }], forecast: [], fetchedAt: 0 };
    expect(sowingAdvice(dec, '2026-12-04', SOUTH).status).toBe('dry-season');
  });

  it('au Nord, la saison commence en juin', () => {
    const may: RainData = { past: [{ date: '2026-05-20', mm: 0 }], forecast: [], fetchedAt: 0 };
    expect(sowingAdvice(may, '2026-05-20', 16).status).toBe('dry-season');
    expect(sowingAdvice(may, '2026-05-20', SOUTH).status).toBe('too-dry');
  });

  it('champ irrigué : pas besoin d’attendre la pluie', () => {
    expect(sowingAdvice(make(zeros(14), zeros(7)), TODAY, SOUTH, true).status).toBe('irrigated');
  });
});
