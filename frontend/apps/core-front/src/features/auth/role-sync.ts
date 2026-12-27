import { getUser, setUser } from '@/features/auth/auth';
import { isPreview } from '@/features/auth/preview';
import { fetchAccount } from '@/features/profile/repository';

let checked = false;

/**
 * 문서를 새로 열 때 한 번, 저장한 계정의 권한을 서버 값에 맞춘다.
 * 조회 캐시(QueryClient)를 거치지 않는다 — 거기서는 401 이 로그인 상태를 지운다.
 */
export async function syncRoleOnce(): Promise<void> {
  // 언어 전환처럼 레이아웃이 다시 마운트돼도 다시 부르지 않게 모듈에 남긴다
  if (checked) return;
  checked = true;

  const user = getUser();
  if (!user || user.onboardingCompletedAt === null || isPreview(user)) return;

  try {
    const account = await fetchAccount();
    const current = getUser();
    // 응답을 기다리는 동안 다른 탭에서 계정이 바뀌었으면 버린다
    if (current?.id !== account.id || current.role === account.role) return;
    setUser({ ...current, role: account.role });
  } catch {
    // 실패하면 저장된 권한대로 보인다
  }
}
