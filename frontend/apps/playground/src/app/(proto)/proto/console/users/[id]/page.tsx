import { Suspense } from 'react';

import { UserDetail } from '@console/components/UserDetail';

import { SPEC } from './spec';
import { ScreenSpecRegistrar } from '@/proto/annotate';

export const metadata = { title: '유저 상세' };

export default async function UserAdminDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div>
      <ScreenSpecRegistrar spec={SPEC} />
      <Suspense>
        <UserDetail id={decodeURIComponent(id)} />
      </Suspense>
    </div>
  );
}
