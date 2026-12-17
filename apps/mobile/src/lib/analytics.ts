import { setEventMirror } from '@/data/queries';

/**
 * Product analytics (PostHog, toreview §302). Off unless EXPO_PUBLIC_POSTHOG_KEY is set, and then
 * loaded lazily, as crash reports are. Every usage event the app records (`track()`) is mirrored
 * here, screens are counted as the route changes, and the signed-in person is named.
 */
type PostHogClient = {
  capture(event: string, properties?: Record<string, unknown>): void;
  screen(name: string, properties?: Record<string, unknown>): Promise<void> | void;
  identify(id: string, properties?: Record<string, unknown>): void;
  reset(): void;
};

let client: PostHogClient | null = null;

export function startAnalytics(): void {
  const key = process.env.EXPO_PUBLIC_POSTHOG_KEY;
  if (!key || client) return;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy, so no key means no load.
    const { PostHog } = require('posthog-react-native') as {
      PostHog: new (key: string, options: Record<string, unknown>) => PostHogClient;
    };
    client = new PostHog(key, {
      host: process.env.EXPO_PUBLIC_POSTHOG_HOST ?? 'https://us.i.posthog.com',
      captureAppLifecycleEvents: true,
      personProfiles: 'identified_only',
    });
    setEventMirror((name, properties) => client?.capture(name, properties));
  } catch {
    // Analytics we can't start is no reason to stop the app from starting.
  }
}

export function trackScreen(path: string): void {
  void client?.screen(path);
}

export function identifyUser(user: { id: string; email: string; firstName: string; lastName: string }): void {
  client?.identify(user.id, {
    email: user.email,
    name: `${user.firstName} ${user.lastName}`.trim(),
  });
}

export function resetAnalytics(): void {
  client?.reset();
}
