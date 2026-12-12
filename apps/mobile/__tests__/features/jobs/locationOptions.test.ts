import { US_CITIES } from '@/data/models';
import {
  ANYWHERE_IN_US,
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
    expect(values(BROAD_LOCATION_OPTIONS)).toEqual([ANYWHERE_IN_US, REMOTE_ONLY]);

    // Every US city in the shared list is offered, the tech-hiring hubs first.
    expect(values(CITY_LOCATION_OPTIONS)).toEqual(US_CITIES.map(cityLocationLabel));
    expect(values(CITY_LOCATION_OPTIONS).slice(0, 4)).toEqual([
      'San Francisco, CA',
      'San Jose, CA',
      'New York, NY',
      'Seattle, WA',
    ]);
    expect(new Set(values(CITY_LOCATION_OPTIONS)).size).toBe(CITY_LOCATION_OPTIONS.length);

    expect(values(LOCATION_OPTIONS)).toEqual([
      ...values(BROAD_LOCATION_OPTIONS),
      ...values(CITY_LOCATION_OPTIONS),
    ]);
    expect(CITY_LOCATION_OPTIONS.every((option) => option.kind === 'city')).toBe(true);
    expect(BROAD_LOCATION_OPTIONS.every((option) => option.kind === 'broad')).toBe(true);
  });

  it('offers no Indian city (owner, 2026-12-13: the launch country only)', () => {
    expect(values(LOCATION_OPTIONS).join('|')).not.toMatch(/\bIndia\b|Bengaluru/);
  });

  it('narrows to the matching cities, ignoring case and surrounding or doubled spaces', () => {
    expect(values(filterCityOptions('seattle'))).toEqual(['Seattle, WA']);
    expect(values(filterCityOptions('SEATTLE'))).toEqual(['Seattle, WA']);
    expect(values(filterCityOptions('  seattle  '))).toEqual(['Seattle, WA']);
    expect(values(filterCityOptions('salt  lake'))).toEqual(['Salt Lake City, UT']);
    // A partial term is enough — the field filters as you type.
    expect(values(filterCityOptions('aus'))).toEqual(['Austin, TX']);
  });

  it('finds a city by its short name or a neighbouring city', () => {
    expect(values(filterCityOptions('nyc'))).toEqual(['New York, NY']);
    expect(values(filterCityOptions('bay area'))).toEqual(['San Francisco, CA']);
    expect(values(filterCityOptions('palo alto'))).toEqual(['San Jose, CA']);
    expect(values(filterCityOptions('durham'))).toEqual(['Raleigh, NC']);
  });

  it('ranks names that start with the query ahead of ones that only contain it', () => {
    // San Francisco, San Jose, San Antonio and San Diego start with "san"; Santa Monica (an alias
    // of Los Angeles) does too, but Los Angeles itself only contains it in that alias.
    const hits = values(filterCityOptions('san'));
    expect(hits.slice(0, 2)).toEqual(['San Francisco, CA', 'San Jose, CA']);
    expect(hits).toContain('San Diego, CA');
  });

  it('returns every city when nothing is typed, and none when nothing matches', () => {
    expect(filterCityOptions('')).toHaveLength(CITY_LOCATION_OPTIONS.length);
    expect(filterCityOptions('   ')).toHaveLength(CITY_LOCATION_OPTIONS.length);
    expect(filterCityOptions('zzzz')).toEqual([]);
  });

  it('always offers the two broad answers — empty query, matching query or none at all', () => {
    for (const query of ['', 'seattle', 'zzzz']) {
      expect(values(filterLocationOptions(query)).slice(0, 2)).toEqual([
        ANYWHERE_IN_US,
        REMOTE_ONLY,
      ]);
    }
    expect(values(filterLocationOptions('zzzz'))).toEqual([ANYWHERE_IN_US, REMOTE_ONLY]);
    expect(values(filterLocationOptions(''))).toEqual(values(LOCATION_OPTIONS));
  });
});
