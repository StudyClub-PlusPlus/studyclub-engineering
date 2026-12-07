// 구글 캘린더 연동 OAuth 착지점. 연동 팝업에서 열리며 code · state · error 를 opener(내 스터디룸)로
// postMessage 하고 창을 닫는다. 로그인 콜백(/api/auth/callback)으로 오면 로그인 흐름이 code 를 가로채서 경로를 따로 둔다.
import { NextRequest } from 'next/server';

import { CALENDAR_OAUTH_SOURCE } from '@/features/calendar/oauth-popup';

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  // 쿼리값이 <script> 안에 들어간다. '<' 를 이스케이프해 </script> 로 빠져나가지 못하게 한다
  const payload = JSON.stringify({
    source: CALENDAR_OAUTH_SOURCE,
    code: q.get('code') ?? '',
    state: q.get('state') ?? '',
    error: q.get('error') ?? '',
  }).replace(/</g, '\\u003c');

  // 받는 쪽 출처를 자기 출처로 고정한다. code 가 다른 사이트의 opener 로 새지 않게
  const html = `<!doctype html><html><body><script>
    (function () {
      var data = ${payload};
      if (window.opener) { window.opener.postMessage(data, window.location.origin); }
      window.close();
      document.write("캘린더 연동 처리 중… 이 창은 자동으로 닫힙니다.");
    })();
  </script></body></html>`;

  return new Response(html, {
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}
