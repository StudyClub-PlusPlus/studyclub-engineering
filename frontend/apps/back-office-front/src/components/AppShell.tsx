'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

import { HeaderTimeZone } from './HeaderTimeZone';
import { Sidebar } from '@/components/Sidebar';
import { ProfileTimeZoneSync } from '@/lib/use-display-timezone';

// 로그인 전(/login)에는 사이드바·헤더 없이 children 만 렌더. 그 외에는 운영 콘솔 셸.
export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() || '/';

  if (pathname === '/login') {
    return <main className='min-h-screen'>{children}</main>;
  }

  return (
    <div className='flex min-h-screen'>
      <ProfileTimeZoneSync />
      <Sidebar />
      <div className='flex min-w-0 flex-1 flex-col'>
        <header className='sticky top-0 z-20 flex min-h-16 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-(--color-border) bg-[color-mix(in_srgb,var(--color-bg)_82%,transparent)] px-6 py-2 backdrop-blur-md'>
          <div className='type-label-lg'>StudyClub Back Office</div>
          <div className='flex min-w-0 max-w-full flex-wrap items-center gap-3'>
            <HeaderTimeZone key={pathname} />
            <span className='rounded-full bg-(--color-surface-subtle) px-2.5 py-1 type-label-sm text-(--color-fg-muted)'>
              운영자 콘솔
            </span>
          </div>
        </header>
        <main className={`mx-auto w-full flex-1 px-6 py-8 ${pathname === '/studies' ? '' : 'max-w-5xl'}`}>
          {children}
        </main>
      </div>
    </div>
  );
}
