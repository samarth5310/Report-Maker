import { redirect } from 'next/navigation';
import { requireAdminUser } from '@/lib/supabase/admin';
import AdminDashboardClient from '@/components/AdminDashboardClient';

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  const ctx = await requireAdminUser();
  if (!ctx) {
    redirect('/dashboard');
  }

  return <AdminDashboardClient adminEmail={ctx.profile.email || ctx.user.email || 'Admin'} />;
}
