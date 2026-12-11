import { INDIA_CITIES } from '@/data/models';
import {
  ANYWHERE_IN_INDIA,
  BROAD_LOCATION_OPTIONS,
  CITY_LOCATION_OPTIONS,
  LOCATION_OPTIONS,
  REMOTE_ONLY,
  cityLocationLabel,
  filterCityOptions,
  filterLocationOptions,
} from '@/features/jobs/locationOptions';

const values = (options: readonly { value: string }[]) => options.map((option) => option.value);

describe('locationOptions (Discover location picker)', () => {
  it('assembles the two broad answers ahead of every city suggestion', () => {
    expect(values(BROAD_LOCATION_OPTIONS)).toEqual([ANYWHERE_IN_INDIA, REMOTE_ONLY]);

    // Every Indian city in the shared list is offered, the hiring metros first.
    expect(values(CITY_LOCATION_OPTIONS)).toEqual(
      INDIA_CITIES.map((city) => cityLocationLabel(city.name)),
    );
    expect(values(CITY_LOCATION_OPTIONS).slice(0, 4)).toEqual([
      'Bengaluru, India',
      'Hyderabad, India',
      'Pune, India',
      'Mumbai, India',
    ]);
    expect(CITY_LOCATION_OPTIONS.length).toBeGreaterThan(100);
    expect(new Set(values(CITY_LOCATION_OPTIONS)).size).toBe(CITY_LOCATION_OPTIONS.length);

    expect(values(LOCATION_OPTIONS)).toEqual([
      ...values(BROAD_LOCATION_OPTIONS),
      ...values(CITY_LOCATION_OPTIONS),
    ]);
    expect(CITY_LOCATION_OPTIONS.every((option) => option.kind === 'city')).toBe(true);
    expect(BROAD_LOCATION_OPTIONS.every((option) => option.kind === 'broad')).toBe(true);
  });

  it("offers the seeded 'Bengaluru, India' verbatim, so the header's choice comes up marked", () => {
    expect(values(CITY_LOCATION_OPTIONS)).toContain('Bengaluru, India');
  });

  it('narrows to the matching cities, ignoring case and surrounding or doubled spaces', () => {
    expect(values(filterCityOptions('pune'))).toEqual(['Pune, India']);
    expect(values(filterCityOptions('PUNE'))).toEqual(['Pune, India']);
    expect(values(filterCityOptions('  pune  '))).toEqual(['Pune, India']);
    expect(values(filterCityOptions('delhi  ncr'))).toEqual(['Delhi NCR, India']);
    // A partial term is enough — the field filters as you type.
    expect(values(filterCityOptions('mum'))).toEqual(['Mumbai, India']);
  });

  it('finds a city by its old or common spelling', () => {
    expect(values(filterCityOptions('bangalore'))).toEqual(['Bengaluru, India']);
    expect(values(filterCityOptions('gurgaon'))).toEqual(['Gurugram, India']);
    expect(values(filterCityOptions('cochin'))).toEqual(['Kochi, India']);
    expect(values(filterCityOptions('vizag'))).toEqual(['Visakhapatnam, India']);
  });

  it('ranks names that start with the query ahead of ones that only contain it', () => {
    // Patna and Patiala start with "pat"; Visakhapatnam only contains it.
    const hits = values(filterCityOptions('pat'));
    expect(hits.slice(0, 2)).toEqual(['Patiala, India', 'Patna, India']);
    expect(hits).toContain('Visakhapatnam, India');
  });

  it('returns every city when nothing is typed, and none when nothing matches', () => {
    expect(filterCityOptions('')).toHaveLength(CITY_LOCATION_OPTIONS.length);
    expect(filterCityOptions('   ')).toHaveLength(CITY_LOCATION_OPTIONS.length);
    expect(filterCityOptions('zzzz')).toEqual([]);
  });

  it('always offers the two broad answers — empty query, matching query or none at all', () => {
    for (const query of ['', 'pune', 'zzzz']) {
      expect(values(filterLocationOptions(query)).slice(0, 2)).toEqual([
        ANYWHERE_IN_INDIA,
        REMOTE_ONLY,
      ]);
    }
    expect(values(filterLocationOptions('zzzz'))).toEqual([ANYWHERE_IN_INDIA, REMOTE_ONLY]);
    expect(values(filterLocationOptions(''))).toEqual(values(LOCATION_OPTIONS));
  });
});
