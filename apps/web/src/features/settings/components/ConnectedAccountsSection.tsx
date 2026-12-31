'use client';

import type { ConnectedAccount, ConnectedProvider } from '@nextkin/shared/models';
import { useConnectedAccounts, useCurrentUser } from '@nextkin/shared/queries';
import Image from 'next/image';
import Link from 'next/link';
import { type ComponentType, type ReactNode, type SVGProps } from 'react';

import { AccountCard } from '@/features/account/components/AccountCard';
import { GmailAccountRow } from '@/features/mail/components/GmailAccountRow';
import { gmailConfigured } from '@/features/mail/googleToken';
import { cn } from '@/lib/cn';
import { Button } from '@/ui/Button';
import { cardPad, cardSurface } from '@/ui/Card';
import { ArrowRightIcon } from '@/ui/icons';
import {
  LogoGoogleIllustration,
  SettingsAccountIllustration,
  SettingsConnectedIllustration,
  SettingsPasswordIllustration,
  SettingsPrivacyIllustration,
} from '@/ui/illustrations';
import { Skeleton } from '@/ui/Skeleton';
import { StateView } from '@/ui/StateView';
import { Tag } from '@/ui/Tag';

import { CONNECTED_PROVIDER } from '../settingsLibrary';
import { useReveal } from '@/lib/useReveal';

const link =
  'rounded-sm text-text-brand hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600';

/** Each provider's mark: Google's is the four-colour G the Home board draws (286:180). */
const LOGO: Record<ConnectedProvider, ComponentType<SVGProps<SVGSVGElement>>> = {
  google: LogoGoogleIllustration,
};

function AccountRow({
  account,
  onManage,
}: {
  account: ConnectedAccount;
  onManage: (() => void) | null;
}) {
  const { name, line } = CONNECTED_PROVIDER[account.provider];
  const Logo = LOGO[account.provider];

  return (
    <li className="rounded-md bg-neutral-50 px-5 py-4">
      <div className="flex flex-wrap items-center gap-4">
        <span
          aria-hidden
          className="flex size-12 shrink-0 items-center justify-center rounded-md border border-border-subtle bg-surface-card shadow-card"
        >
          <Logo className="size-7" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-body-l text-text-primary">{name}</p>
          <p className="text-body-s text-text-tertiary">{line}</p>
        </div>
      </div>

      {/* "Sign in with Google" (577:2388): what linking it changes about signing in. */}
      <div className="mt-4 flex items-center gap-4 border-t border-border-subtle pt-4">
        <span aria-hidden className="flex w-12 shrink-0 justify-center">
          <SettingsPasswordIllustration className="h-auto w-9" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-body-m text-text-primary">Sign in with {name}</p>
          <p className="text-body-s text-text-tertiary">
            {account.connected
              ? `You can sign in with ${name}.`
              : `Sign in with ${name} once, using the same email, and it links here.`}
          </p>
        </div>
        {account.connected ? (
          // The success tone's own ink is about 3:1 on its tint, and this pill is the row's one
          // word for its state, so it takes the darker success ink the match badges use (4.6:1).
          <Tag tone="success" shape="pill" className="gap-1.5 text-success-text">
            <span aria-hidden className="size-1.5 rounded-full bg-current" />
            Connected
          </Tag>
        ) : (
          <Tag tone="neutral" shape="pill" className="gap-1.5">
            <span aria-hidden className="size-1.5 rounded-full bg-current" />
            Not connected
          </Tag>
        )}
        {onManage && (
          <Button
            variant="secondary"
            size="sm"
            aria-label={`${account.connected ? 'Manage' : 'Connect'} ${name}`}
            onClick={onManage}
          >
            {account.connected ? 'Manage' : 'Connect'}
          </Button>
        )}
      </div>
    </li>
  );
}

/** "How connecting works" (577:2417-2443): three points, each with its duotone glyph. */
const POINTS: readonly {
  title: string;
  line: ReactNode;
  Art: ComponentType<SVGProps<SVGSVGElement>>;
}[] = [
  {
    title: 'We only access the information you permit.',
    line: (
      <Link href="/legal/privacy" className={link}>
        Learn more about how we use your data.
      </Link>
    ),
    Art: SettingsPrivacyIllustration,
  },
  {
    title: 'One account, two ways in',
    line: 'Google sign-in links to your existing account when the email matches.',
    Art: SettingsAccountIllustration,
  },
];

/**
 * "How connecting works" (577:2408): the checkout drawing mobile's BILLING 02 opens on (a page
 * behind a padlock, 680:95), and what linking an account does and doesn't let NextKin see.
 */
function HowItWorksCard() {
  return (
    <section
      aria-labelledby="how-connecting-works"
      className={cn(cardSurface, cardPad, 'flex flex-wrap items-center gap-x-8 gap-y-4')}
    >
      <div aria-hidden className="flex h-44 w-64 shrink-0 items-center justify-center">
        <Image
          src="/illustrations/v2/connected.webp"
          alt=""
          width={560}
          height={304}
          className="h-auto w-56 object-contain"
        />
      </div>
      <div className="min-w-0 flex-1 basis-80">
        <h2 id="how-connecting-works" className="text-title-l font-medium text-text-primary">
          How connecting works
        </h2>
        <p className="mt-0.5 text-body-s text-text-tertiary">
          What NextKin can see, and how accounts link.
        </p>
        <ul className="mt-4 flex flex-col gap-3.5">
          {POINTS.map(({ title, line, Art }) => (
            <li key={title} className="flex items-center gap-3.5">
              <span aria-hidden className="flex w-9 shrink-0 justify-center">
                <Art className="h-auto max-h-7 w-9" />
              </span>
              <span className="min-w-0">
                <span className="block text-body-m text-text-primary">{title}</span>
                <span className="block text-body-s text-text-tertiary">{line}</span>
              </span>
            </li>
          ))}
        </ul>
        <Link
          href="/legal/privacy"
          className={cn(link, 'mt-4 inline-flex items-center gap-1.5 text-body-s')}
        >
          View privacy policy
          <ArrowRightIcon aria-hidden className="size-4" />
        </Link>
      </div>
    </section>
  );
}

/**
 * "Settings → Connected accounts", built from your mockup and redrawn as 554:3547: the Google card
 * with its sign-in status under it, then how connecting works. By your call it follows V2 rather
 * than the mockup's six providers: V2 §7.1 lets a user sign in with Google or Apple, and the
 * mockup draws Google, so Google is the one row. It shows whether Google is linked;
 * Connect and Manage open the sign-in service's window, which does both (`toreview.md` §30, §322).
 */
export function ConnectedAccountsSection({
  onManage = null,
}: {
  /** Opens the window that links and unlinks an account; null where there is none. */
  onManage?: (() => void) | null;
}) {
  const accounts = useConnectedAccounts();
  const userId = useCurrentUser().data?.id;
  const reveal = useReveal(accounts.data != null);

  if (accounts.isPending) {
    // The two cards at their loaded heights (`toreview.md` §102).
    return (
      <>
        <Skeleton className="h-44 rounded-lg" />
        <Skeleton className="h-64 rounded-lg" />
      </>
    );
  }
  // A failed refetch keeps the list it had, so the error shows only when there is none.
  if (!accounts.data) {
    return (
      <StateView
        tone="danger"
        title="Couldn't load your connected accounts"
        message="Check your connection and try again."
        actionLabel="Try again"
        onAction={() => void accounts.refetch()}
      />
    );
  }

  return (
    <div className={cn('flex flex-col gap-6', reveal && 'animate-reveal')}>
      <AccountCard
        Art={SettingsConnectedIllustration}
        title="Connected accounts"
        description="The accounts you sign in with."
      >
        {accounts.data.length === 0 ? (
          <StateView
            title="No accounts to connect"
            message="Accounts you can sign in with will show up here."
            className="py-6"
          />
        ) : (
          <ul aria-label="Sign-in accounts" className="mt-5 flex flex-col gap-3">
            {accounts.data.map((account) => (
              <AccountRow key={account.provider} account={account} onManage={onManage} />
            ))}
          </ul>
        )}
        {/* Mail read on this device for application updates (§275): not a way to sign in. */}
        {gmailConfigured() ? (
          <ul aria-label="Mail" className="mt-3 flex flex-col gap-3">
            <GmailAccountRow userId={userId} />
          </ul>
        ) : null}
      </AccountCard>
      <HowItWorksCard />
    </div>
  );
}
