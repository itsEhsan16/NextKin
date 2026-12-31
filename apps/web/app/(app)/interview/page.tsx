import { redirect } from 'next/navigation';

/** Interview Prep is in the phone app; the web version is not built yet (`toreview.md` §321). Old links land on Home. */
export default function InterviewPage() {
  redirect('/');
}
