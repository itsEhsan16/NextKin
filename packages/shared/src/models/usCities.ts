/**
 * US cities a job seeker might pick as where they want to work: the big tech-hiring hubs first,
 * then the metros with a real tech job market, A–Z. Product copy, not fixtures: the Jobs location
 * picker searches it (owner, 2026-12-13: the launch country's cities, not India's).
 *
 * Each city carries its state's postal code, shown as "Austin, TX". Common short names and the
 * metro's other cities sit in `aliases`, so "sf", "nyc" or "palo alto" finds the right row.
 */
export type UsCity = {
  name: string;
  /** Two-letter postal code. */
  state: string;
  /** Other names, matched by search only; never shown. */
  aliases?: readonly string[];
};

export const US_CITIES: readonly UsCity[] = [
  // The tech-hiring hubs first: what the picker shows before a search.
  {
    name: 'San Francisco',
    state: 'CA',
    aliases: ['SF', 'Bay Area', 'San Francisco Bay Area', 'Oakland'],
  },
  {
    name: 'San Jose',
    state: 'CA',
    aliases: [
      'Silicon Valley',
      'Palo Alto',
      'Mountain View',
      'Sunnyvale',
      'Santa Clara',
      'Cupertino',
      'Menlo Park',
    ],
  },
  { name: 'New York', state: 'NY', aliases: ['NYC', 'New York City', 'Manhattan', 'Brooklyn'] },
  { name: 'Seattle', state: 'WA', aliases: ['Bellevue', 'Redmond', 'Kirkland'] },
  { name: 'Austin', state: 'TX' },
  { name: 'Boston', state: 'MA', aliases: ['Cambridge'] },
  { name: 'Los Angeles', state: 'CA', aliases: ['LA', 'Santa Monica', 'Irvine'] },
  {
    name: 'Washington',
    state: 'DC',
    aliases: ['DC', 'Washington DC', 'Arlington', 'Reston', 'Northern Virginia'],
  },
  { name: 'Chicago', state: 'IL' },
  { name: 'Denver', state: 'CO', aliases: ['Boulder'] },
  // Then everything else, A–Z.
  { name: 'Atlanta', state: 'GA' },
  { name: 'Baltimore', state: 'MD' },
  { name: 'Charlotte', state: 'NC' },
  { name: 'Columbus', state: 'OH' },
  { name: 'Dallas', state: 'TX', aliases: ['Fort Worth', 'DFW', 'Plano', 'Irving'] },
  { name: 'Detroit', state: 'MI', aliases: ['Ann Arbor'] },
  { name: 'Houston', state: 'TX' },
  { name: 'Indianapolis', state: 'IN' },
  { name: 'Kansas City', state: 'MO' },
  { name: 'Las Vegas', state: 'NV' },
  { name: 'Miami', state: 'FL', aliases: ['Fort Lauderdale'] },
  { name: 'Minneapolis', state: 'MN', aliases: ['St. Paul', 'Twin Cities'] },
  { name: 'Nashville', state: 'TN' },
  { name: 'Orlando', state: 'FL' },
  { name: 'Philadelphia', state: 'PA', aliases: ['Philly'] },
  { name: 'Phoenix', state: 'AZ', aliases: ['Scottsdale', 'Tempe', 'Chandler'] },
  { name: 'Pittsburgh', state: 'PA' },
  { name: 'Portland', state: 'OR' },
  { name: 'Raleigh', state: 'NC', aliases: ['Durham', 'Research Triangle', 'Raleigh-Durham'] },
  { name: 'Sacramento', state: 'CA' },
  { name: 'Salt Lake City', state: 'UT', aliases: ['SLC', 'Lehi', 'Silicon Slopes'] },
  { name: 'San Antonio', state: 'TX' },
  { name: 'San Diego', state: 'CA' },
  { name: 'St. Louis', state: 'MO', aliases: ['Saint Louis'] },
  { name: 'Tampa', state: 'FL' },
];
