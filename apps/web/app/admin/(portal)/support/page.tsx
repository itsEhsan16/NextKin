import type { Metadata } from 'next';
import { SupportScreen } from '@/features/admin/trust/support/SupportScreen';
import { PageTransition } from '@/ui/PageTransition';

export const metadata: Metadata = { title: 'Support · NextKin Admin' };

export default function AdminSupportPage() {
  return (
    <PageTransition>
      <SupportScreen />
    </PageTransition>
  );
}
