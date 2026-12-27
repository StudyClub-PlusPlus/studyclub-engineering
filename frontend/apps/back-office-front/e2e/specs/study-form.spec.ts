// PRD 부분 연결: BO-ST-001-S01/S03 (등록 창·날짜 검증 일부)
// 전체 대응표: docs/frontend-development-guide/admin-e2e-prd-map.md
import { expect, test } from '@playwright/test';

test('진행 종료일이 모집 마감일 뒤가 아니면 등록을 막는다 — 시작일은 마감일 앞이어도 된다', async ({ page }) => {
  let createRequests = 0;
  page.on('request', (request) => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/admin/studies') {
      createRequests += 1;
    }
  });

  await page.goto('/studies?new=1');
  await expect(page.getByRole('dialog', { name: '스터디 등록' })).toBeVisible();

  await page.getByRole('textbox', { name: '스터디 제목', exact: true }).fill('날짜 검증 스터디');
  await page.getByRole('textbox', { name: '한 줄 소개', exact: true }).fill('모집 마감 후에 시작합니다.');
  await page.getByRole('radiogroup', { name: '카테고리', exact: true }).getByRole('radio', { name: '데이터' }).click();
  await page.locator('#deadline').fill('2026-11-10');

  // 모집과 진행은 따로다 — 진행 시작일 달력은 모집 마감일 앞 날도 고를 수 있다 (ST-049)
  const startAt = page.locator('#startAt');
  await page.getByRole('button', { name: '진행 시작일 달력 열기' }).click();
  const calendar = page.getByRole('dialog', { name: '진행 시작일 날짜 고르기' });
  await expect(calendar.getByRole('button', { name: /2026년 11월 9일/ })).toBeEnabled();
  await page.keyboard.press('Escape');
  await expect(calendar).toBeHidden();
  await startAt.fill('2026-11-09');
  const endAt = page.locator('#endAt');
  await endAt.fill('2026-11-10');
  await page.getByRole('button', { name: '등록', exact: true }).click();

  await expect(page.getByText('진행 종료일은 모집 마감일 다음 날부터 고를 수 있어요.')).toBeVisible();
  await expect(endAt).toHaveAttribute('aria-invalid', 'true');
  await expect(startAt).not.toHaveAttribute('aria-invalid', 'true');
  expect(createRequests).toBe(0);
});

test('제목을 비우고 등록하면 제목 칸으로 화면과 포커스를 옮긴다', async ({ page }) => {
  await page.goto('/studies?new=1');
  const dialog = page.getByRole('dialog', { name: '스터디 등록' });
  await expect(dialog).toBeVisible();
  const title = page.getByRole('textbox', { name: '스터디 제목', exact: true });
  await page.getByRole('textbox', { name: '한 줄 소개', exact: true }).fill('제목만 비웁니다.');
  await page.getByRole('radiogroup', { name: '카테고리', exact: true }).getByRole('radio', { name: '데이터' }).click();
  await page.locator('#deadline').fill('2099-12-01');
  await page.getByRole('textbox', { name: '자료 드라이브 주소', exact: true }).scrollIntoViewIfNeeded();

  await dialog.getByRole('button', { name: '등록', exact: true }).click();

  await expect(title).toBeFocused();
  await expect(title).toBeInViewport();
});
