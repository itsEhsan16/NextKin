// Re-export shim. This module moved to @nextkin/shared when the web app landed; the app keeps
// importing it from `@/data/*` so the data-layer boundary and its lint fence are unchanged.
export * from '@nextkin/shared/queries';

// Mobile-only helpers over the shared hooks.
export { useQueriesSettled } from './useQueriesSettled';
export { useBackendServiceStatus } from './useBackendServiceStatus';
export { useAppVersionPolicy, type AppVersionPolicy } from './useAppVersionPolicy';
export { useUpgradeRequired } from '../upgradeRequired';
export { useIsOnline } from './useIsOnline';
export {
  appleSignInAvailable,
  appleSignInShown,
  backendAuth,
  beginMockAccount,
  googleSignInAvailable,
  useAppleSignIn,
  useConfirmSignUp,
  useGoogleSignIn,
  usePasswordSignIn,
  useResendSignUpCode,
  useStartSignUp,
} from './useAuth';
// The account screen's password change: on Clerk the password changes there (§173).
export { useChangeSignInPassword, useHasSignInPassword } from './useChangePassword';
export { useChangeSignInEmail, type EmailStep } from './useChangeEmail';
