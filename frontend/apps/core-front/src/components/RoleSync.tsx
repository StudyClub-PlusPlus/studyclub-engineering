'use client';

import { useEffect } from 'react';

import { syncRoleOnce } from '@/features/auth/role-sync';

/** 헤더가 없는 로그인 · 온보딩 화면에서도 문서를 연 시점을 기준으로 삼으려고 앱 뿌리에 둔다 */
export function RoleSync() {
  useEffect(() => {
    void syncRoleOnce();
  }, []);
  return null;
}
