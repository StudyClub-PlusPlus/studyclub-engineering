// NEXT_PUBLIC_* 는 빌드 때 박힌다. 서버 라우트 실행 시점에는 비어 있어 클라이언트 컴포넌트에서만 읽는다.
export const BACKOFFICE_URL = process.env.NEXT_PUBLIC_BACKOFFICE_URL ?? 'http://localhost:4701';
