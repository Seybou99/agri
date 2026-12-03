import { fetchClimateData, isDefaultClimateData } from '../climateService';

const KEYS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const monthly = (values: number[]) => Object.fromEntries(KEYS.map((k, i) => [k, values[i]]));

/** Pluie en mm par jour, comme la renvoie NASA POWER */
const RAIN_PER_DAY = [0, 0, 0.1, 0.5, 2, 4.5, 7.5, 9.5, 6.5, 2, 0.2, 0];

function nasaResponse(rain = RAIN_PER_DAY) {
  return {
    properties: {
      parameter: {
        PRECTOTCORR: monthly(rain),
        T2M: monthly([26, 29, 31, 33, 32, 29, 27, 26, 27, 28, 27, 26]),
        T2M_MAX: monthly([34, 37, 39, 40, 39, 35, 32, 31, 32, 34, 35, 34]),
        T2M_MIN: monthly([18, 21, 24, 26, 26, 24, 22, 22, 22, 22, 20, 18]),
      },
    },
  };
}

const mockFetch = (impl: () => Promise<unknown>) => {
  global.fetch = jest.fn(impl) as unknown as typeof fetch;
};

describe('normales climatiques NASA POWER', () => {
  afterEach(() => jest.restoreAllMocks());

  it('demande les normales 1991-2020 et convertit la pluie en mm par mois', async () => {
    mockFetch(async () => ({ ok: true, json: async () => nasaResponse() }));
    const climate = await fetchClimateData(12.64, -8.0);

    const url = String((global.fetch as jest.Mock).mock.calls[0][0]);
    expect(url).toContain('climatology');
    expect(url).toContain('start=1991');
    expect(url).toContain('end=2020');

    expect(climate.monthlyRainfall).toHaveLength(12);
    expect(climate.monthlyRainfall[7]).toBe(Math.round(9.5 * 31)); // août
    expect(climate.annualRainfall).toBe(climate.monthlyRainfall.reduce((s, v) => s + v, 0));
    expect(climate.monthlyTempMean).toHaveLength(12);
    expect(isDefaultClimateData(climate)).toBe(false);
  });

  it('renvoie des valeurs de secours repérables quand le service ne répond pas', async () => {
    mockFetch(async () => ({ ok: false, status: 503, statusText: 'Unavailable' }));
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    expect(isDefaultClimateData(await fetchClimateData(12.64, -8.0))).toBe(true);
  });

  it('ignore les mois sans donnée (-999) au lieu de calculer une pluie fausse', async () => {
    const rain = [...RAIN_PER_DAY];
    rain[3] = -999;
    mockFetch(async () => ({ ok: true, json: async () => nasaResponse(rain) }));
    expect(isDefaultClimateData(await fetchClimateData(12.64, -8.0))).toBe(true);
  });
});
