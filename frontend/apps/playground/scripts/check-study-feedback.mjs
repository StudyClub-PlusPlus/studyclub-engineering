import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright-core';

const base = process.env.PLAYGROUND_URL ?? 'http://localhost:4702';
const url = (path) => new URL(`/proto/core/ko/${path}`, base).href;

test('스터디 화면마다 같은 문의창이 열리고 의견을 보내면 보던 화면에 머문다', async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.clock.setFixedTime(new Date('2026-11-28T18:00:00Z'));
  const action = page.getByRole('button', { name: '개선 의견 남기기', exact: true });
  const dialog = page.getByRole('dialog', { name: '개선 의견 남기기' });
  const idea = dialog.getByRole('radio', { name: '개선 의견', exact: true });
  const schedule = 'my/joined/1/schedule';
  const retro = 'my/joined/18/schedule/retro';
  const write = retro + '/write?meeting=claude-code-source-study-s8';
  const body = dialog.getByRole('textbox', { name: /내용/ });
  const retroAnswer = page.getByRole('textbox', { name: /좋았던 점/ });
  const draft = '회고를 쓰는 중입니다.';
  const title = '회고 작성 화면 의견';

  for (const route of [
    'studies', 'studies/1', 'my/saved', 'my/joined',
    schedule, schedule + '/attendance', schedule + '/notice', retro, write,
  ]) {
    await page.goto(url(route));
    if (route === write) await retroAnswer.fill(draft);
    if (route === 'my/joined' || route === 'my/saved') {
      const saved = route === 'my/saved';
      const heading = page.getByRole('heading', { name: saved ? '찜한 스터디' : '내 스터디룸', exact: true });
      await heading.waitFor();
      for (const width of [375, 1280]) {
        await page.setViewportSize({ width, height: 800 });
        const titleBox = await heading.boundingBox();
        const buttonBox = await action.boundingBox();
        assert.ok(titleBox && buttonBox);
        if (saved) {
          const roomBox = await page.getByRole('button', { name: '내 스터디룸', exact: true }).boundingBox();
          assert.ok(roomBox);
          assert.ok(roomBox.x >= titleBox.x + titleBox.width);
          assert.ok(buttonBox.x >= roomBox.x + roomBox.width);
          assert.ok(Math.abs(buttonBox.y - roomBox.y) < 2);
        }
        assert.ok(buttonBox.x >= titleBox.x + titleBox.width);
        assert.ok(Math.abs((buttonBox.y + buttonBox.height / 2) - (titleBox.y + titleBox.height / 2)) < 2);
      }
    }
    await action.click();
    await idea.waitFor();
    assert.ok(await idea.isChecked());
    assert.equal(await body.inputValue(), '');
    const caretAtStart = await body.evaluate((el) =>
      document.activeElement === el && el.selectionStart === 0 && el.selectionEnd === 0,
    );
    assert.ok(caretAtStart);
    await dialog.getByRole('radio', { name: '오류 신고' }).check();
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(page.url(), url(route));
  }

  await action.click();
  assert.ok(await idea.isChecked());
  await dialog.getByRole('textbox', { name: /제목/ }).fill(title);
  const send = dialog.getByRole('button', { name: '전송' });
  for (const insufficient of ['', '123456789']) {
    await body.fill(insufficient);
    await send.click();
    await dialog.getByText('내용을 10자 이상 입력해 주세요.').waitFor();
  }
  const submitted = '작성을 마친 뒤에도 수정하고 싶어요.';
  await body.fill(submitted);
  await send.click();
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(page.url(), url(write));
  assert.equal(await retroAnswer.inputValue(), draft);
  await page.goto(url('my/feedbacks'));
  await page.getByRole('row', { name: new RegExp('개선 의견.*' + title) }).click();
  const detailBody = page.getByRole('article').getByText(/작성을 마친 뒤에도 수정하고 싶어요/);
  assert.equal(await detailBody.textContent(), submitted);
  await page.goto(url('my/feedbacks'));
  assert.equal(await action.count(), 0);
  await page.getByRole('button', { name: '문의하기' }).first().click();
  const general = page.getByRole('dialog', { name: '문의·오류 신고' });
  await general.waitFor();
  assert.equal(await general.getByRole('radio', { checked: true }).count(), 0);
  assert.equal(await general.getByRole('textbox', { name: /내용/ }).inputValue(), '');
});
