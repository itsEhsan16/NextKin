import { InterviewPracticeScreen } from '@/features/interview/screens/InterviewPracticeScreen';
import { PageTransition } from '@/ui/PageTransition';

export default async function InterviewPracticePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <PageTransition>
      <InterviewPracticeScreen id={decodeURIComponent(id)} />
    </PageTransition>
  );
}
