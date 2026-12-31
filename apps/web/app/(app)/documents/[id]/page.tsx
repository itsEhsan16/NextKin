import { redirect } from 'next/navigation';

/** Documents is off the menu until files can be stored (`toreview.md` §321). Old links land on Home. */
export default function DocumentViewerPage() {
  redirect('/');
}
