/**
 * The detail panel's tabs as the board draws them (304:2723), back at the owner's word
 * (2026-11-13: "I like this design, so bring it back"). Benefits lists the job's benefits (or its
 * perks); the board's Reviews tab isn't drawn, since nothing holds reviews (`toreview.md` §321).
 */
export type JobDetailTab = 'overview' | 'about' | 'skills' | 'benefits';

export const JOB_DETAIL_TABS: readonly { id: JobDetailTab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'about', label: 'About' },
  { id: 'skills', label: 'Skills' },
  { id: 'benefits', label: 'Benefits' },
];
