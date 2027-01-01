import { LEGAL_CONTACT, LEGAL_ENTITY } from '@nextkin/shared/legal';
import type { Route } from 'next';
import Link from 'next/link';

import { cn } from '@/lib/cn';
import { cardSurface } from '@/ui/Card';
import { BUTTON_VARIANT } from '@/ui/buttonStyles';

import { PublicShell } from './PublicShell';

const card = cn(cardSurface, 'rounded-xl p-5.5 shadow-card');
const body = 'mt-3 text-body-m text-text-secondary';

/**
 * Where a deletion request is made without the app. Google Play's Data safety form asks for a
 * public address that names the app and its developer as the store listing does, gives the steps
 * to request deletion, and says what is deleted, what is kept and for how long. It is served on the
 * marketing host too (`landingHost.ts`), so nextkin.ai/account-deletion works signed out.
 *
 * What it says is what the product does and what the privacy policy promises: the in-app and web
 * deletions call the same server delete (`DELETE /me`); live data goes within 30 days and backups
 * within 35 (`packages/shared/src/legal/privacy.ts`, "How long we keep it"). The request inbox is
 * the legal contact, not a separate privacy@ address (owner, 2026-12-16; was a placeholder, §244).
 */
export function AccountDeletionScreen() {
  return (
    <PublicShell>
      <article className="flex flex-col gap-4">
        <section className={card}>
          <h1 className="text-h2 font-bold text-text-primary">Delete your NextKin account</h1>
          <p className={body}>
            NextKin is an app by {LEGAL_ENTITY}, on the web, Android and iPhone. This page explains
            how to delete your NextKin account and the data in it, including if you no longer have
            the app. Deleting can’t be undone, so export anything you want to keep first: in the
            app, Settings, then <strong>Export my data</strong>; on the web, Settings,{' '}
            <strong>Privacy &amp; data</strong>, then <strong>Prepare my data</strong>.
          </p>
        </section>

        <section className={card}>
          <h2 className="text-title-l font-semibold text-text-primary">In the app</h2>
          <p className={body}>
            Open <strong>Profile</strong>, tap the <strong>Settings</strong> gear, then under{' '}
            <strong>Account</strong> tap <strong>Delete account</strong> and confirm.
          </p>
        </section>

        <section className={card}>
          <h2 className="text-title-l font-semibold text-text-primary">On the web</h2>
          <p className={body}>
            Sign in, open <strong>Settings</strong>, choose <strong>Delete account</strong>, then
            press <strong>Delete my account</strong>.
          </p>
          <Link
            href={'/settings?tab=delete' as Route}
            className={cn(
              BUTTON_VARIANT.secondary,
              'mt-4 inline-flex h-control-md items-center rounded-md px-4 text-body-m font-semibold',
            )}
          >
            Sign in to delete
          </Link>
        </section>

        <section className={card}>
          <h2 className="text-title-l font-semibold text-text-primary">
            Without the app, or if you can’t sign in
          </h2>
          <p className={body}>
            Email{' '}
            <a
              href={`mailto:${LEGAL_CONTACT}?subject=Delete%20my%20NextKin%20account`}
              className="font-semibold text-text-brand"
            >
              {LEGAL_CONTACT}
            </a>{' '}
            from the email address on your account, with the subject “Delete my NextKin account”. We
            may ask you to confirm it is really you, then delete the account and tell you by email.
            We act on every request within 30 days.
          </p>
        </section>

        <section className={card}>
          <h2 className="text-title-l font-semibold text-text-primary">What is deleted</h2>
          <p className={body}>
            Your profile, sign-in, resumes, cover letters, uploaded files, saved jobs, applications,
            assistant history and settings. Sign-in stops at once and every session ends. The data
            is then permanently deleted from our live systems within 30 days, and from backups as
            they expire, within 35 days. We never restore a deleted account from a backup.
          </p>
        </section>

        <section className={card}>
          <h2 className="text-title-l font-semibold text-text-primary">What is kept</h2>
          <p className={body}>
            Records of payments, for as long as tax law requires, and nothing else from your
            account. Crash reports carry no name, email or resume text. The{' '}
            <Link href={'/legal/privacy' as Route} className="font-semibold text-text-brand">
              privacy policy
            </Link>{' '}
            has the details.
          </p>
        </section>
      </article>
    </PublicShell>
  );
}
