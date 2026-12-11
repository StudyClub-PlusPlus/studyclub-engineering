import { z } from 'zod';

// 백엔드 API 를 브라우저에서 직접 부른다. 중계(BFF) 라우트를 두지 않는다.
//
// 인증은 **쿠키**로 간다 — 액세스 토큰은 httpOnly 라 JS 가 값을 읽어 Authorization 헤더를 만들 수
// 없다. 대신 `credentials: 'include'` 로 브라우저가 쿠키를 싣고, 백엔드(JwtAuthFilter)가 쿠키에서
// 토큰을 꺼낸다. 토큰을 localStorage 로 내리지 않는다 — XSS 한 번에 털린다.
//
// 그래서 두 가지가 전제다:
//   1) 백엔드 CORS 허용 오리진이 **좁게** 유지될 것 (`cors.allowed-origins`)
//   2) 배포 환경에서 쿠키가 API 도메인까지 닿을 것 (`AUTH_COOKIE_DOMAIN`, 로컬은 불필요)

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:8080';

/** API 경로를 브라우저가 직접 열 주소로. `<img src>` 처럼 `http()` 를 거치지 않는 요청에 쓴다. */
export function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** 백엔드 `errorCode`. 같은 상태 코드 안에서 화면이 다르게 움직여야 할 때(409 여러 종류) 분기에 쓴다. */
    readonly code?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export class ApiResponseError extends Error {
  constructor(readonly cause: unknown) {
    super('서버 응답 형식이 올바르지 않습니다. 잠시 후 다시 시도해 주세요.');
    this.name = 'ApiResponseError';
  }
}

/** 백엔드 오류 바디는 `{ errorCode, errorMessage }` 다. */
function messageOf(body: unknown, status: number): string {
  if (body && typeof body === 'object') {
    const b = body as { errorMessage?: string; message?: string };
    if (b.errorMessage) return b.errorMessage;
    if (b.message) return b.message;
  }
  return `요청에 실패했습니다 (${status})`;
}

function codeOf(body: unknown): string | undefined {
  if (body && typeof body === 'object') {
    const code = (body as { errorCode?: unknown }).errorCode;
    if (typeof code === 'string') return code;
  }
  return undefined;
}

/** @param onHeaders 성공 응답의 헤더를 본다 — 등록 201 의 `Location` 에서 새 ID 를 읽을 때 쓴다 */
export async function http<T>(
  path: string,
  schema: z.ZodType<T>,
  init?: RequestInit,
  onHeaders?: (headers: Headers) => void,
): Promise<T> {
  const request: RequestInit = {
    cache: 'no-store',
    credentials: 'include', // 쿠키 인증 — 빼면 전부 401 이다
    ...init,
  };
  let res = await fetch(`${API_BASE}${path}`, request);
  if (res.status === 401) {
    const refreshed = await fetch('/api/auth/refresh', { method: 'POST', signal: init?.signal });
    if (refreshed.ok) res = await fetch(`${API_BASE}${path}`, request);
    // 갱신 장애를 원래의 401로 숨기면 QueryCache가 로그아웃까지 실행한다.
    else if (refreshed.status !== 401) res = refreshed;
  }
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch (error) {
    if (res.ok) throw new ApiResponseError(error);
  }
  if (!res.ok) throw new ApiError(res.status, messageOf(body, res.status), codeOf(body));
  onHeaders?.(res.headers);
  const result = schema.safeParse(body);
  if (!result.success) throw new ApiResponseError(result.error);
  return result.data;
}

/** 쿼리스트링 — 값이 없는 조건은 넣지 않는다(빈 문자열이 필터로 잡히면 결과가 달라진다). */
export function qs(params: Record<string, string | number | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}
