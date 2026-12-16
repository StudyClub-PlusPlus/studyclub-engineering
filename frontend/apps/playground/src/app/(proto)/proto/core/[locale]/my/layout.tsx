'use client';

import { useParams, usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';

import { memberEntryPath, SESSION_CHANGE } from '@core/lib/auth';
import { syncPreview } from '@core/lib/preview';

/** 하위 화면이 쿼리를 소비하거나 개인 데이터를 읽기 전에 가입 상태를 확인한다. */
export default function MemberLayout({ children }: { children: ReactNode }) {
  const { locale } = useParams();
  const path = usePathname();
  const router = useRouter();
  const [allowedPath, setAllowedPath] = useState<string | null>(null);

  useEffect(() => {
    function checkAccess() {
      const next = window.location.pathname + window.location.search + window.location.hash;
      const entry = memberEntryPath(syncPreview(), locale === 'en' ? 'en' : 'ko', next);
      setAllowedPath(entry ? null : path);
      if (entry) router.replace(entry);
    }
    checkAccess();
    window.addEventListener(SESSION_CHANGE, checkAccess);
    return () => window.removeEventListener(SESSION_CHANGE, checkAccess);
  }, [locale, path, router]);

  return allowedPath === path ? children : null;
}
