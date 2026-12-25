import { describe, expect, it } from 'vitest';

import { returnPath, skipsDiscordStep } from './model';

describe('returnPath', () => {
  it('보던 화면(홈 포함)으로 돌아간다', () => {
    expect(returnPath('/ko', 'ko')).toBe('/ko');
    expect(returnPath('/ko/studies/3', 'ko')).toBe('/ko/studies/3');
  });

  it('바깥 주소·로그인 화면·빈 값은 /my 로', () => {
    expect(returnPath('https://evil.example', 'ko')).toBe('/ko/my');
    expect(returnPath('//evil.example', 'ko')).toBe('/ko/my');
    expect(returnPath('/ko/login', 'ko')).toBe('/ko/my');
    expect(returnPath(null, 'en')).toBe('/en/my');
  });
});

describe('skipsDiscordStep — 가입 목적별 복귀 (리뷰 8)', () => {
  it('행사 신청 · 문의 작성 · 개선 의견은 디스코드 연결 단계를 건너뛴다', () => {
    expect(skipsDiscordStep('/ko/events/5?apply=1')).toBe(true);
    expect(skipsDiscordStep('/en/events/5?apply=1')).toBe(true);
    expect(skipsDiscordStep('/ko/my/feedbacks?write=1')).toBe(true);
    expect(skipsDiscordStep('/ko/studies?feedback=idea')).toBe(true);
    expect(skipsDiscordStep('/ko/studies/3?feedback=idea')).toBe(true);
    expect(skipsDiscordStep('/ko/my/saved?feedback=idea')).toBe(true);
    expect(skipsDiscordStep('/ko/my/joined?feedback=idea')).toBe(true);
  });

  it('일반 가입과 스터디 신청은 디스코드 연결 단계를 거친다', () => {
    expect(skipsDiscordStep('/ko/my')).toBe(false);
    expect(skipsDiscordStep('/ko')).toBe(false);
    expect(skipsDiscordStep('/ko/studies/3?apply=1')).toBe(false);
    expect(skipsDiscordStep('/ko/events/5')).toBe(false);
    expect(skipsDiscordStep('/ko/my/feedbacks')).toBe(false);
  });
});
