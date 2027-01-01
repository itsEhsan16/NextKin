import { useLocalSearchParams } from 'expo-router';

import { NewInterviewSetScreen } from '@/features/interview';

export default function NewInterviewSetRoute() {
  const { resumeId, jobId, roleTitle } = useLocalSearchParams<{
    resumeId?: string;
    jobId?: string;
    roleTitle?: string;
  }>();
  return <NewInterviewSetScreen resumeId={resumeId} jobId={jobId} roleTitle={roleTitle} />;
}
