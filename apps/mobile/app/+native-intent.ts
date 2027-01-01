/** Web pages under a path the app opens, which the app shows on a screen of its own (audit M17). */
function appPath(pathname: string): string | null {
  const [, section, id, rest] = pathname.split('/');
  if (!id || !rest) return null;
  if (section === 'jobs' && rest === 'tailor') return `/create/tailor?jobId=${id}`;
  if (section === 'resumes' && rest === 'edit') return `/resumes/${id}`;
  return null;
}

/**
 * Android and iOS hand a share over as a system URL with no matching route. Home is where it lands:
 * `ShareHost` takes it from there once someone is signed in, so a share made while signed out isn't
 * lost at the sign-in screen. A link to the website opens the app's screen for that page. Every
 * other link passes through untouched.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    const url = new URL(path);
    if (url.hostname === 'expo-sharing') return '/';
    return (url.protocol === 'https:' && appPath(url.pathname)) || path;
  } catch {
    // A plain path, which is what an in-app link looks like.
    return path;
  }
}
