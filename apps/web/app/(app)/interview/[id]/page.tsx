import { InterviewPracticeScreen } from '@/features/interview/screens/InterviewPracticeScreen';

export default async function InterviewPracticePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <InterviewPracticeScreen id={decodeURIComponent(id)} />;
}
