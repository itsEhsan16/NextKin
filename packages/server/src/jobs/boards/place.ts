/**
 * The country a board's free-text location names ("San Francisco, CA" → US, "Remote (Canada)" → CA,
 * "Berlin, Germany" → DE, "Bengaluru" → IN). Boards write locations however they like, so this reads
 * the common shapes and returns null when unsure: a wrong country would hide a job from the people
 * it suits, while null only leaves it to the location text (toreview §288).
 */

const COUNTRIES: Record<string, string> = {
  'united states': 'US', 'united states of america': 'US', usa: 'US', us: 'US', america: 'US',
  germany: 'DE', deutschland: 'DE', australia: 'AU', india: 'IN', canada: 'CA', 'united kingdom': 'GB',
  uk: 'GB', england: 'GB', scotland: 'GB', ireland: 'IE', france: 'FR', spain: 'ES', portugal: 'PT',
  netherlands: 'NL', 'the netherlands': 'NL', belgium: 'BE', switzerland: 'CH', austria: 'AT',
  sweden: 'SE', norway: 'NO', denmark: 'DK', finland: 'FI', poland: 'PL', italy: 'IT', czechia: 'CZ',
  'czech republic': 'CZ', romania: 'RO', estonia: 'EE', lithuania: 'LT', latvia: 'LV', greece: 'GR',
  israel: 'IL', 'united arab emirates': 'AE', uae: 'AE', singapore: 'SG', japan: 'JP', 'south korea': 'KR',
  korea: 'KR', china: 'CN', 'hong kong': 'HK', taiwan: 'TW', philippines: 'PH', indonesia: 'ID',
  malaysia: 'MY', thailand: 'TH', vietnam: 'VN', 'new zealand': 'NZ', brazil: 'BR', mexico: 'MX',
  argentina: 'AR', colombia: 'CO', chile: 'CL', peru: 'PE', 'south africa': 'ZA', nigeria: 'NG',
  kenya: 'KE', egypt: 'EG', turkey: 'TR', 'türkiye': 'TR', pakistan: 'PK', bangladesh: 'BD',
};

const US_STATES: Record<string, true> = Object.fromEntries(
  [
    'AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'FL', 'GA', 'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY', 'LA',
    'ME', 'MD', 'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ', 'NM', 'NY', 'NC', 'ND', 'OH', 'OK',
    'OR', 'PA', 'RI', 'SC', 'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY', 'DC',
  ].map((s) => [s, true]),
);

const US_STATE_NAMES = new Set([
  'alabama', 'alaska', 'arizona', 'arkansas', 'california', 'colorado', 'connecticut', 'delaware', 'florida',
  'georgia', 'hawaii', 'idaho', 'illinois', 'indiana', 'iowa', 'kansas', 'kentucky', 'louisiana', 'maine',
  'maryland', 'massachusetts', 'michigan', 'minnesota', 'mississippi', 'missouri', 'montana', 'nebraska',
  'nevada', 'new hampshire', 'new jersey', 'new mexico', 'new york', 'north carolina', 'north dakota', 'ohio',
  'oklahoma', 'oregon', 'pennsylvania', 'rhode island', 'south carolina', 'south dakota', 'tennessee', 'texas',
  'utah', 'vermont', 'virginia', 'washington', 'west virginia', 'wisconsin', 'wyoming',
]);

/** Cities boards often name on their own. Only unambiguous ones: no "Paris" (Texas) guessing. */
const CITIES: Record<string, string> = {
  'san francisco': 'US', 'new york city': 'US', nyc: 'US', seattle: 'US', 'los angeles': 'US', boston: 'US',
  chicago: 'US', austin: 'US', denver: 'US', atlanta: 'US', 'mountain view': 'US', 'palo alto': 'US',
  'menlo park': 'US', 'san jose': 'US', 'sunnyvale': 'US', 'washington dc': 'US', 'bay area': 'US',
  'sf bay area': 'US', berlin: 'DE', munich: 'DE', 'münchen': 'DE', hamburg: 'DE', frankfurt: 'DE', cologne: 'DE',
  sydney: 'AU', melbourne: 'AU', brisbane: 'AU', perth: 'AU', bengaluru: 'IN', bangalore: 'IN', hyderabad: 'IN',
  pune: 'IN', mumbai: 'IN', chennai: 'IN', gurugram: 'IN', gurgaon: 'IN', noida: 'IN', 'new delhi': 'IN',
  delhi: 'IN', toronto: 'CA', vancouver: 'CA', montreal: 'CA', london: 'GB', dublin: 'IE', amsterdam: 'NL',
  stockholm: 'SE', zurich: 'CH', 'zürich': 'CH', tokyo: 'JP', seoul: 'KR', 'tel aviv': 'IL', 'são paulo': 'BR',
  'sao paulo': 'BR', 'mexico city': 'MX', warsaw: 'PL', madrid: 'ES', barcelona: 'ES', lisbon: 'PT',
};

/** The country code a location names, or null. The first place that resolves wins. */
export function countryOf(location: string): string | null {
  if (!location.trim()) return null;
  // Each place in a multi-location string ("San Francisco, CA; Remote (US)") is read in turn.
  for (const place of location.split(/[;|•\n]| or |\/(?=\s)/i)) {
    const found = countryOfPlace(place);
    if (found) return found;
  }
  return null;
}

function countryOfPlace(place: string): string | null {
  const parts = place
    .split(/[,()\-–—]/)
    .map((p) => p.trim())
    .filter(Boolean);
  const lowered = parts.map((p) => p.toLowerCase().replace(/\.$/, ''));
  // Country names first, then cities, and US states last: "Bangalore, IN" is India, not Indiana.
  for (const lower of [...lowered].reverse()) if (COUNTRIES[lower]) return COUNTRIES[lower]!;
  for (const lower of lowered) if (CITIES[lower]) return CITIES[lower]!;
  // A state is only trusted after a comma ("Austin, TX"), never as a lone word.
  if (parts.length > 1) {
    for (const [i, part] of parts.entries()) {
      if (i > 0 && /^[A-Z]{2}$/.test(part) && US_STATES[part]) return 'US';
      if (US_STATE_NAMES.has(lowered[i]!)) return 'US';
    }
  }
  // "Remote US", "US Remote", "Remote - Germany" without separators.
  const words = place.toLowerCase().replace(/[^a-zà-ÿ ]/g, ' ').split(/\s+/).filter(Boolean);
  for (const word of words) if (word !== 'us' && COUNTRIES[word]) return COUNTRIES[word]!;
  if (/\b(us|usa)\b/i.test(place) && /remote/i.test(place)) return 'US';
  return null;
}
