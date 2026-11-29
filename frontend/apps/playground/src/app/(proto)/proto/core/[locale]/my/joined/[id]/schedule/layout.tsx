import { Suspense } from 'react';

import { StudyManageShell } from '@core/components/StudyManageShell';

export default function StudyManageLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense>
      <StudyManageShell>{children}</StudyManageShell>
    </Suspense>
  );
}
