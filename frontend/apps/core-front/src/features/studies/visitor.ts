// 조회 수를 셀 때 같은 브라우저를 알아보는 1st-party 무작위 ID. 개인정보를 담지 않는다.
// API 는 다른 오리진이라 쿠키가 자동으로 가지 않는다 — 값을 읽어 요청 본문에 싣는다.
const NAME = 'sc_visitor';
const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function getVisitorId(): string {
  const saved = document.cookie
    .split('; ')
    .find((cookie) => cookie.startsWith(`${NAME}=`))
    ?.slice(NAME.length + 1);
  if (saved && UUID.test(saved)) return saved;

  const id = crypto.randomUUID();
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${NAME}=${id}; Path=/; Max-Age=${ONE_YEAR_SECONDS}; SameSite=Lax${secure}`;
  return id;
}
