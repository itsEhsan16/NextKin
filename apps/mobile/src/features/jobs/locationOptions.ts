/**
 * The Discover location picker's option list and its search, kept pure so both the sheet and the
 * unit test read the same source (the `profileForms.ts` pattern).
 *
 * The list is static — it never loads and never fails — so the sheet has no loading or error
 * state; see the note in `LocationSheetBody`.
 */
import { INDIA_CITIES } from '@/data/models';

export type LocationOptionKind =
  /** "Anywhere in India" / "Remote only" — answers that are not a place at all. */
  | 'broad'
  /** One of the metros the listings hire in. */
  | 'city';

export type LocationOption = {
  /** The exact string the store records and the Discover header chip shows. */
  value: string;
  kind: LocationOptionKind;
};

export const ANYWHERE_IN_INDIA = 'Anywhere in India';
export const REMOTE_ONLY = 'Remote only';

/**
 * The store seeds `location` as "Bengaluru, India", and that string is what the header chip
 * shows, so the picker has to offer it verbatim or the seeded choice would come up unmarked.
 * Every city in the list is Indian, so the country is the same for all of them.
 */
export const cityLocationLabel = (city: string): string => `${city}, India`;

/** The two broad answers, always offered — no search term can rule them out. */
export const BROAD_LOCATION_OPTIONS: readonly LocationOption[] = [
  { value: ANYWHERE_IN_INDIA, kind: 'broad' },
  { value: REMOTE_ONLY, kind: 'broad' },
];

/** Case-insensitive and whitespace-tolerant, inside the string as well as around it. */
function normalise(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

/** Every city in `INDIA_CITIES`, the hiring metros first. */
export const CITY_LOCATION_OPTIONS: readonly LocationOption[] = INDIA_CITIES.map((city) => ({
  value: cityLocationLabel(city.name),
  kind: 'city' as const,
}));

/** What each city row answers to: its name and its other spellings, normalised once. */
const CITY_TERMS: ReadonlyMap<string, readonly string[]> = new Map(
  INDIA_CITIES.map((city) => [
    cityLocationLabel(city.name),
    [city.name, ...(city.aliases ?? [])].map((term) => normalise(term)),
  ]),
);

/** The whole picker, in the order it is drawn: the broad answers first, then the cities. */
export const LOCATION_OPTIONS: readonly LocationOption[] = [
  ...BROAD_LOCATION_OPTIONS,
  ...CITY_LOCATION_OPTIONS,
];

/**
 * How well a row answers the query: 0 = a name or spelling starts with it, 1 = some word in one
 * starts with it, 2 = it appears inside one, null = no match. Old spellings count ("bangalore").
 */
function matchRank(option: LocationOption, needle: string): number | null {
  const terms = CITY_TERMS.get(option.value) ?? [normalise(option.value)];
  let best: number | null = null;
  for (const term of terms) {
    const rank = term.startsWith(needle)
      ? 0
      : term.split(/[\s-]/).some((word) => word.startsWith(needle))
        ? 1
        : term.includes(needle)
          ? 2
          : null;
    if (rank !== null && (best === null || rank < best)) best = rank;
  }
  return best;
}

export function matchesLocationQuery(option: LocationOption, query: string): boolean {
  const needle = normalise(query);
  return needle.length === 0 || matchRank(option, needle) !== null;
}

/**
 * The cities left after the search box, best matches first (a name that starts with what was
 * typed beats one that only contains it; ties keep list order). Empty is a real answer — the
 * sheet says so.
 */
export function filterCityOptions(query: string): LocationOption[] {
  const needle = normalise(query);
  if (!needle) return [...CITY_LOCATION_OPTIONS];
  return CITY_LOCATION_OPTIONS.map((option, index) => ({
    option,
    index,
    rank: matchRank(option, needle),
  }))
    .filter(
      (hit): hit is { option: LocationOption; index: number; rank: number } => hit.rank !== null,
    )
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((hit) => hit.option);
}

/** The full list for a query: the broad answers survive it, the cities are narrowed by it. */
export function filterLocationOptions(query: string): LocationOption[] {
  return [...BROAD_LOCATION_OPTIONS, ...filterCityOptions(query)];
}
