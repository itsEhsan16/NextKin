/**
 * Does this text read as somebody's resume rather than a job description? (owner, 2026-12-13: a
 * reference resume uploaded as the job came back as a resume "for" that resume, its owner's skills
 * listed as the job's keywords.) Checked before the model reads anything, so it costs nothing.
 *
 * A resume and a job description share words ("Experience", "Education", "Skills"), so one cue
 * never decides it. All three of these must hold:
 * - contact details near the top: an email address or a phone number in the first 600 characters;
 * - at least three resume headings standing on their own line (Work Experience, Education…);
 * - at least two date ranges ("Jul 2025 – Sep 2025", "2022 - 2026", "Mar 2024 - Present");
 * and the text must carry almost none of a job description's own phrasing (requirements,
 * responsibilities, "you will", "we are looking for"…). A posting that lists a recruiter's email
 * and an "Education" line still has its requirements, so it is never mistaken for a resume.
 */
const HEADING =
  /^\s*(summary|professional summary|profile|objective|(work |professional )?experience|employment( history)?|education|projects|(technical )?skills|certifications?|achievements|extracurricular|languages)\s*:?\s*$/gim;
const RANGE =
  /\b(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+)?(?:19|20)\d{2}\s*(?:-|–|—|to)\s*(?:(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+)?(?:19|20)\d{2}|present|current|now)\b/gi;
const EMAIL = /[\w.+-]+@[\w-]+\.[\w.]+/;
const PHONE = /(?:\+\d{1,3}[\s-]?)?(?:\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}|\d{5}[\s-]?\d{5})/;
const JD_CUES =
  /\b(responsibilities|requirements|qualifications|what you('|’)ll do|you will|you'll|we are looking|we're looking|about the role|about the job|about us|who you are|nice to have|benefits|perks|apply now|how to apply|equal opportunity|job description|the ideal candidate|must have)\b/gi;

export function looksLikeAResume(text: string): boolean {
  const head = text.slice(0, 600);
  if (!EMAIL.test(head) && !PHONE.test(head)) return false;
  const headings = new Set((text.match(HEADING) ?? []).map((h) => h.trim().toLowerCase().replace(/:$/, '')));
  if (headings.size < 3) return false;
  if ((text.match(RANGE) ?? []).length < 2) return false;
  return (text.match(JD_CUES) ?? []).length <= 1;
}
