// QueryClient 생성 — 서버는 요청마다 새로, 브라우저는 모듈 싱글턴 하나.
// 서버에서 하나를 공유하면 사용자 A 의 캐시가 B 에게 보인다 (TanStack Advanced SSR 가이드).
import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';

import { clearSession } from '@/features/auth/auth';
import { goToProfileCompletion, isProfileRequired } from '@/features/profile-fields/errors';
import { track } from '@/lib/analytics';
import { ApiError } from '@/lib/http';

// 401 은 세션이 끊긴 것 — 화면마다 처리하지 않는다. 사용자 사이트는 로그인으로 밀지 않고
// 세션만 비운다(공개 화면이 대부분이라, 보던 목록에서 튕기는 게 더 나쁘다).
function clearOnUnauthorized(error: unknown) {
  if (error instanceof ApiError && error.status === 401) clearSession();
}

function makeQueryClient(): QueryClient {
  return new QueryClient({
    queryCache: new QueryCache({
      onError: clearOnUnauthorized,
    }),
    // 저장 요청(읽음 · 모두 읽음 · 신청 등)도 조회와 같다 — 401 이면 세션을 비운다. 화면은 각자 실패 문구만 다룬다.
    // 뮤테이션은 회원이 직접 한 동작이다. 프로필이 비어 막히면 보충 입력으로 보내고, 끝나면 이 화면으로 돌아온다.
    // 조회(queryCache)는 화면이 알아서 부른 것이라 이동시키지 않는다 — 열어 둔 기존 일정 조회까지 막힌다.
    mutationCache: new MutationCache({
      onError: (error, _variables, _result, mutation) => {
        clearOnUnauthorized(error);
        if (typeof window === 'undefined' || !isProfileRequired(error)) return;
        if (mutation.meta?.handlesProfileRequired) return;
        track({ name: 'Profile Backfill Redirected', props: { source: 'action' } });
        goToProfileCompletion();
      },
    }),
    defaultOptions: {
      // 탭을 옮기거나 화면에 다시 들어오면(다시 마운트) 새로 읽는다. 서버가 심어 준 initialData 를
      // 곧바로 다시 부르지 않아야 하는 조회는 그 훅에서 staleTime 을 따로 둔다(studies/queries.ts)
      queries: { staleTime: 0, retry: 0, refetchOnWindowFocus: false },
      mutations: { retry: 0 },
    },
  });
}

let browserQueryClient: QueryClient | undefined;

export function getQueryClient(): QueryClient {
  if (typeof window === 'undefined') return makeQueryClient();
  browserQueryClient ??= makeQueryClient();
  return browserQueryClient;
}
