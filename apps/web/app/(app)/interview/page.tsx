import { InterviewListScreen } from '@/features/interview/screens/InterviewListScreen';
import { PageTransition } from '@/ui/PageTransition';

/** Interview Prep: the practice sets (V2 §7.15). */
export default function InterviewPage() {
  return (
    <PageTransition>
      <InterviewListScreen />
    </PageTransition>
  );
}
