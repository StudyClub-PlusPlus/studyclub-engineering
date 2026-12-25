// @vitest-environment node
import { NextRequest } from 'next/server';

import { describe, expect, it } from 'vitest';

import { GET } from './route';

async function html(query: string) {
  return (await GET(new NextRequest(`http://localhost/api/calendar/callback?${query}`))).text();
}

describe('구글 캘린더 OAuth 콜백', () => {
  it('code · state · error 를 캘린더 표식과 함께 opener 로 보낸다', async () => {
    const page = await html('code=c-1&state=s-1&error=access_denied');

    expect(page).toContain('"source":"studyclub-calendar-oauth"');
    expect(page).toContain('"code":"c-1"');
    expect(page).toContain('"state":"s-1"');
    expect(page).toContain('"error":"access_denied"');
  });

  it('없는 쿼리는 빈 문자열로 보낸다', async () => {
    const page = await html('error=access_denied');

    expect(page).toContain('"code":""');
    expect(page).toContain('"state":""');
  });

  it('쿼리값으로 </script> 를 끊고 스크립트를 넣을 수 없다', async () => {
    const page = await html(`code=${encodeURIComponent('</script><script>alert(1)</script>')}&state=s`);

    expect(page.match(/<script>/g)).toHaveLength(1);
    expect(page).toContain('\\u003c/script>');
  });

  it("자기 출처로만 보내고 '*' 를 쓰지 않는다", async () => {
    const page = await html('code=c&state=s');

    expect(page).toContain('window.opener.postMessage(data, window.location.origin)');
    expect(page).not.toContain("'*'");
    expect(page).not.toContain('"*"');
    expect(page).toContain('window.close()');
    expect(page).toContain('캘린더 연동 처리 중');
  });

  it('code · state 가 담긴 응답은 캐시하지 않는다', async () => {
    const response = await GET(new NextRequest('http://localhost/api/calendar/callback?code=c&state=s'));

    expect(response.headers.get('Cache-Control')).toBe('no-store');
  });
});
