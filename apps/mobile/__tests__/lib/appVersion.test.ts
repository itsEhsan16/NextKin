import Constants, { ExecutionEnvironment } from 'expo-constants';

import { appVersionLine } from '@/lib/appVersion';

const mockApp = { nativeBuildVersion: '37' as string | null, nativeApplicationVersion: '1.0.0' };
jest.mock('expo-application', () => ({
  get nativeBuildVersion() {
    return mockApp.nativeBuildVersion;
  },
  get nativeApplicationVersion() {
    return mockApp.nativeApplicationVersion;
  },
}));

const environment = Constants as { executionEnvironment?: string };
const before = environment.executionEnvironment;

describe('the version line in Settings (audit L12)', () => {
  afterEach(() => {
    environment.executionEnvironment = before;
    mockApp.nativeBuildVersion = '37';
  });

  it('names the installed build', () => {
    environment.executionEnvironment = ExecutionEnvironment.Standalone;
    expect(appVersionLine()).toBe('NextKin 1.0.0 (build 37)');
  });

  it('leaves the build out in Expo Go, whose number isn’t ours, and where there is none', () => {
    environment.executionEnvironment = ExecutionEnvironment.StoreClient;
    expect(appVersionLine()).toBe('NextKin 1.0.0');
    environment.executionEnvironment = ExecutionEnvironment.Standalone;
    mockApp.nativeBuildVersion = null;
    expect(appVersionLine()).toBe('NextKin 1.0.0');
  });
});
