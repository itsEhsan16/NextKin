import * as Application from 'expo-application';
import Constants, { ExecutionEnvironment } from 'expo-constants';

/**
 * "NextKin 1.0.0 (build 12)": the installed app's own version and build number. The build is left
 * out where there is none of ours to name: in Expo Go it would be Expo Go's.
 */
export function appVersionLine(): string {
  const version = Constants.expoConfig?.version ?? Application.nativeApplicationVersion;
  const inExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
  const build = inExpoGo ? null : Application.nativeBuildVersion;
  return ['NextKin', version, build ? `(build ${build})` : null].filter(Boolean).join(' ');
}
