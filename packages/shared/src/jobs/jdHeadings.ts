import type { JdSectionKind } from './jdSections';

/** How a posting's headings name their section (toreview §129, §314). Shared by both readers. */

/** The words that name each kind of section, English and German. */
const KINDS: readonly [JdSectionKind, RegExp][] = [
  [
    'overview',
    /^(?:(?:the |about (?:the|this) )?(?:role|position|job|opportunity)(?: overview| summary| description)?|overview|summary|job (?:summary|description|overview)|position summary|description|die (?:rolle|position)|deine rolle)$/i,
  ],
  [
    'responsibilities',
    /^(?:(?:key |main |core |your )?(?:responsibilities|duties|tasks)|what you(?:'|’)ll (?:do|be doing|work on)|what you will (?:do|be doing)|what you(?:'|’)ll (?:achieve|drive|own|build)|a typical day|the impact you(?:'|’)?(?: wi)?ll (?:have|make)|(?:job|role) (?:responsibilities|duties)|in this role(?:,? you will)?|the work|your (?:impact|mission|day[- ]to[- ]day)|day[- ]to[- ]day|(?:deine |ihre )?aufgaben|responsabilités|das erwartet dich)$/i,
  ],
  [
    'preferred',
    /^(?:preferred(?: qualifications| skills| experience)?|nice[- ]to[- ]haves?|bonus(?: points)?(?: if)?|strong candidates may also(?: have)?|good to have|(?:it(?:'|’)s )?a plus(?: if)?|plus|desired(?: skills| qualifications)?|wünschenswert|von vorteil)$/i,
  ],
  [
    'requirements',
    /^(?:requirements?|qualifications?|(?:minimum|basic|required|core|key|essential) (?:requirements?|skills|qualifications|experience|skills (?:and|&) experience)|experience|(?:skills|experience)(?: (?:and|&) (?:experience|qualifications|skills))?|what you(?:'|’)ll (?:need|bring)|what you bring|what we(?:'|’)re looking for|what we look for|what you should have|your expertise|who you might be|(?:you may|you might) be a (?:good|great) fit if(?: you(?: have)?)?|who you are|must[- ]haves?|about you|you have|your (?:profile|background|skills)|anforderungen|expérience|exigences|dein profil|ihr profil|das bringst du mit)$/i,
  ],
  [
    'benefits',
    /^(?:benefits?|perks(?: (?:and|&) benefits)?|benefits (?:and|&) perks|what we(?:'|’)?(?:ll)? offer|time off|why (?:join us|work (?:with|for) us|you(?:'|’)ll love (?:it|working) here)|our offer|we offer|what(?:'|’)s in it for you|avantages|wir bieten|das bieten wir|deine vorteile)$/i,
  ],
  [
    'compensation',
    /^(?:compensation|salary|pay|pay range|salary range|compensation (?:and|&) benefits|base (?:pay|salary)|gehalt|vergütung)$/i,
  ],
  [
    'location',
    /^(?:location|work(?:ing)? location|where you(?:'|’)ll work|work arrangement|remote(?: work)?|hybrid|standort|arbeitsort)$/i,
  ],
  [
    'how_to_apply',
    /^(?:how to apply|application process|to apply|next steps|interview process|our (?:hiring|interview) process|bewerbung|so bewirbst du dich)$/i,
  ],
  // Last: its "About …" catch-all must not take "About you" or "About the role".
  [
    'about_company',
    /^(?:about (?:us|the company|the team|[\p{L}\d&.' -]{2,40})|who we are|our (?:company|story|mission|team)|company (?:overview|description)|über uns|wer wir sind)$/iu,
  ],
  [
    'other',
    /^(?:equal (?:opportunity|employment).*|eeo.*|diversity.*|disclaimer|additional information|legal|notes?)$/i,
  ],
];

export const cleanHeading = (line: string) =>
  line
    .replace(/^#{1,6}\s+/, '')
    .replace(/^\*\*(.+)\*\*$/, '$1')
    .replace(/\s*(?:[:：]|\.{3}|…)\s*$/, '')
    .trim();

/** What kind of section a heading opens, or undefined when the line is no heading. */
export function headingKind(line: string): JdSectionKind | undefined {
  const text = cleanHeading(line);
  if (!text || text.length > 60) return undefined;
  for (const [kind, pattern] of KINDS) if (pattern.test(text)) return kind;
  return undefined;
}


/**
 * What an employer's own heading is about, by its words: "Must-have pantry staples (minimum
 * qualifications)", "What you'll cook up in your first year". Only for a line already known to be
 * a heading; the exact names above answer first.
 */
const WORDS: readonly [JdSectionKind, RegExp][] = [
  ['how_to_apply', /\b(?:how to apply|application process|interview process|hiring process|next steps)\b/i],
  ['other', /\b(?:equal opportunity|equal employment|eeo|accommodations?|privacy|disclaimer|scams?|inclusion|belonging|relocation|time ?zones?|locations?|in[- ]office|language)\b|\bstatement$|^the \S+ experience$/i],
  ['compensation', /\b(?:compensation|salary|pay|base range|wage|equity)\b/i],
  ['benefits', /\b(?:benefits?|perks?|we(?:'|’)?(?:ll)? offer|in it for you|time off|wellness|insurance|you(?:'|’)ll (?:get|love|enjoy)|take care of you|you can expect as|supports? (?:you|full|our))\b/i],
  [
    'preferred',
    /\b(?:prefer\w*|nice[- ]to[- ]haves?|bonus|an? (?:\w+ )?plus|pluses|desir\w+|optional|even better|ideally|extra credit|stand out|not (?:strictly )?required|may also have|set you apart)\b/i,
  ],
  [
    'requirements',
    /\b(?:requirements?|qualifications?|qualified|you have|you(?:'|’)ve|(?:good|great|strong) fit|must[- ]haves?|should have|need to (?:have|succeed)|you(?:'|’)ll (?:need|bring)|you (?:will )?(?:need|bring)|we need|needs? from you|look(?:ing)? for|who you are|you are|you might|you may be|about you|expertise|experience|skills|background|competenc\w+|ideal candidate|knowledge|to be successful|be successful|thrive|requires?|expect (?:from )?you|(?:candidate|leader|manager|person|you) will have|skill ?sets?|candidate profile|should apply|fit right in|vision of you)\b/i,
  ],
  [
    'responsibilities',
    /\b(?:responsib\w+|duties|you(?:'|’)ll|you will|you can expect to|day[- ]to[- ]day|typical day|your (?:impact|mission|role|job)|impact|in this (?:role|position)|(?:this|the) (?:role|position|job)|what .{0,30}\bdo(?:es|ing)?)\b/i,
  ],
  ['about_company', /\b(?:about (?:us|the (?:team|company))|who we are|our (?:team|culture|values|mission|company)|why (?:join|work))\b/i],
];

export function kindByWords(heading: string): JdSectionKind | undefined {
  const exact = headingKind(heading);
  if (exact) return exact;
  for (const [kind, pattern] of WORDS) if (pattern.test(heading)) return kind;
  return undefined;
}
