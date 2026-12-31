import { redirect } from 'next/navigation';

/** Insights is off the menu until it reads real data (`toreview.md` §321). Old links land on Home. */
export default function InsightsPage() {
  redirect('/');
}
