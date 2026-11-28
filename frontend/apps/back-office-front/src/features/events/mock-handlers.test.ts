import { handlers } from '@studyclub/mock/msw/handlers';
import { setupServer } from 'msw/node';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const server = setupServer(...handlers);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => server.close());

describe('행사 두 화면의 개발용 API', () => {
  it('크루 목록과 관리자 목록을 각각 조회할 수 있다', async () => {
    const crew = await fetch('http://localhost:8080/api/events');
    expect(crew.status).toBe(200);
    expect(Array.isArray(await crew.json())).toBe(true);
    const admin = await fetch('http://localhost:8080/api/admin/events');
    expect(admin.status).toBe(200);
    expect(await admin.json()).toMatchObject({ items: expect.any(Array), total: expect.any(Number) });
  });
});
