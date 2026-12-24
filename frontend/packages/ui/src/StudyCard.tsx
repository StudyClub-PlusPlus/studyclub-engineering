import type { ElementType, HTMLAttributes, ReactNode } from 'react';

import type { LucideIcon } from 'lucide-react';

import { cx } from './cx';
import { categoryArtUrl, categoryMeta, categoryTint } from './StudyThumb';

/**
 * design-system.md §9-5 Study Card — **둘러보기 전용.**
 *
 * 신청하기·찜·인기(HOT) 배지를 두지 않는다. 신청은 상세에서만 한다 — 둘러보는 화면과 신청하는 화면을
 * 섞으면 목록에서 실수로 신청 버튼을 누르는 일이 생긴다.
 *
 * 구조:
 * - 컬러 헤더(고정 높이 160px, 모바일 두 칸일 땐 128px): 카테고리 그라디언트, 글래스 상태 배지, 썸네일과 같은 높이의 카테고리 라벨,
 *   썸네일 아래 제목(모바일 1줄 · sm 이상 2줄), 오른쪽 위 둥근 정사각형 썸네일(sm 이상 64px, 모바일 두 칸 40px로 배지 아래. 올린 사진은 가운데를 잘라 채우고, 없으면 카테고리 그림)
 * - 본문: 한 줄 소개(2줄) + 정보 줄(일정·시간대·시작 예정일 …)
 * - 카드 전체가 링크다(stretched link). 앱은 `linkAs` 로 Next.js `Link` 를 넘긴다.
 *
 * 무엇을 보여 줄지(배지 문구, 날짜 형식, 번역)는 앱이 정해서 넘긴다. 이 부품은 그리기만 한다.
 */
export interface StudyCardDetail {
  icon: LucideIcon;
  label: ReactNode;
  /** 잘리면 안 되는 줄(날짜 등). 기본은 한 줄 말줄임 */
  wrap?: boolean;
}

export interface StudyCardProps extends HTMLAttributes<HTMLDivElement> {
  /** 상세 화면 주소 */
  href: string;
  /** 링크 컴포넌트 (기본 `a`, Next.js 앱은 `Link`) */
  linkAs?: ElementType;
  /** 스터디 제목 (모바일 1줄 · sm 이상 2줄 말줄임, 마우스를 올리면 전체) */
  title: string;
  /** 카테고리 — 공식 표기나 API enum 값. 헤더 색·아이콘·라벨이 여기서 정해진다 */
  category?: string;
  /** 헤더 왼쪽 위 상태 배지 (예: 모집중 D-3) */
  badge?: { label: ReactNode; dotClassName?: string };
  /** 한 줄 소개 (최대 2줄 말줄임) */
  summary?: ReactNode;
  /** 본문 정보 줄 — 위에서부터 차례로 */
  details?: StudyCardDetail[];
  /** 스터디 썸네일 URL. 있으면 카테고리 그림 대신 정사각형(sm 이상 64px · 모바일 40px)으로 잘라 표시한다. */
  image?: string;
}

export function StudyCard({
  href,
  linkAs: LinkComponent = 'a',
  title,
  category,
  badge,
  summary,
  details = [],
  image,
  className,
  ...rest
}: StudyCardProps) {
  const { icon: CategoryIcon, label: categoryLabel } = categoryMeta(category);
  const artUrl = image ?? categoryArtUrl(category);
  const { background, ink } = categoryTint(category);

  return (
    <div {...rest} className={cx('card card-hover relative flex flex-col overflow-hidden', className)}>
      {/* Stretched link — 앵커를 겹치지 않고 카드 전체를 덮는다 */}
      <LinkComponent href={href} className='absolute inset-0 z-[1] rounded-[inherit]' aria-label={title} />

      {/* 컬러 헤더 — 고정 높이. 색은 카테고리를 따라간다(같은 분야 = 같은 색) */}
      <div
        className='relative flex h-32 shrink-0 flex-col overflow-hidden p-3 sm:h-40 sm:p-4'
        style={{ background }}
      >
        {artUrl ? (
          <span
            className='pointer-events-none absolute right-3 top-11 h-10 w-10 overflow-hidden rounded-xl bg-white/60 sm:right-4 sm:top-4 sm:h-16 sm:w-16'
            aria-hidden='true'
          >
            {/* 올린 사진은 가운데를 정사각형으로 자르고, 카테고리 그림은 틀 안에 맞춘다 */}
            {image ? (
              <img src={image} alt='' className='h-full w-full object-cover' />
            ) : (
              <span
                className='block h-full w-full bg-contain bg-center bg-no-repeat'
                style={{ backgroundImage: `url(${artUrl})` }}
              />
            )}
          </span>
        ) : (
          <CategoryIcon
            className='pointer-events-none absolute -bottom-5 -right-4 opacity-15'
            style={{ color: ink }}
            size={104}
            strokeWidth={1.25}
            aria-hidden='true'
          />
        )}
        {badge ? (
          <span className='relative inline-flex w-fit items-center gap-1.5 rounded-pill bg-white/85 px-2.5 py-1 type-label-sm text-fg shadow-sm backdrop-blur-md'>
            {badge.dotClassName && (
              <span className={cx('h-1.5 w-1.5 shrink-0 rounded-full', badge.dotClassName)} aria-hidden='true' />
            )}
            {badge.label}
          </span>
        ) : null}
        {/* 카테고리는 썸네일과 같은 높이에, 제목은 썸네일 아래에 둔다 — 자리를 고정해 제목 줄 수와 상관없이 같은 곳에 온다 */}
        <span
          className='absolute left-3 right-16 top-15 flex items-center gap-1.5 type-label-sm sm:left-4 sm:right-24'
          style={{ color: ink }}
        >
          <CategoryIcon size={12} strokeWidth={1.75} className='shrink-0' />
          <span className='truncate'>{categoryLabel}</span>
        </span>
        {/* 모바일 두 칸은 폭이 좁아 1줄, sm 이상은 2줄 — 넘치면 말줄임, 전체 제목은 마우스를 올리면 보인다 */}
        <h3
          title={title}
          className='absolute inset-x-3 top-23 line-clamp-1 break-keep type-title-lg text-fg sm:inset-x-4 sm:top-22 sm:line-clamp-2'
        >
          {title}
        </h3>
      </div>

      {/* 본문 — 한 줄 소개와 정보 줄을 한 영역에 모은다. 별도 하단 바로 나누지 않는다. */}
      <div className='flex flex-1 flex-col gap-2 p-3 sm:gap-3 sm:p-5'>
        {summary && <p className='line-clamp-2 type-body-sm text-fg-secondary'>{summary}</p>}

        {details.length > 0 && (
          <div className='space-y-1.5 type-label-sm text-fg-muted'>
            {details.map(({ icon: Icon, label, wrap }, i) => (
              <div key={i} className='flex min-w-0 items-center gap-2'>
                <Icon size={13} strokeWidth={1.75} className='shrink-0' />
                <span className={wrap ? 'break-keep' : 'truncate'}>{label}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
