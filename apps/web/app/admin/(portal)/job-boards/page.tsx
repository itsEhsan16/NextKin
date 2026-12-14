import type { Metadata } from 'next';
import { JobBoardsScreen } from '@/features/admin/business/screens/JobBoardsScreen';
import { PageTransition } from '@/ui/PageTransition';

export const metadata: Metadata = { title: 'Job boards · NextKin Admin' };

export default function AdminJobBoardsPage() {
  return (
    <PageTransition>
      <JobBoardsScreen />
    </PageTransition>
  );
}
