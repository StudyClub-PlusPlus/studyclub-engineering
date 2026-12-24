'use client';

import { type HTMLAttributes, type Ref, useEffect, useLayoutEffect, useRef } from 'react';

import { cx } from './cx';

/** design-system.md §9-8 Flash. */
export type FlashProps = HTMLAttributes<HTMLElement> & {
  /** 이 값이 생기거나 바뀔 때 한 번 빛난다. 처음 그릴 때 이미 있어도 빛난다. null 이면 가만히 있다. */
  flashKey: string | number | null | undefined;
  as?: 'span' | 'div';
};

// --duration-flash 와 같은 길이. 모션 줄이기에서는 animationend 가 오지 않아 타이머로 끈다
const FLASH_MS = 1200;

export function Flash({ flashKey, as: Tag = 'span', className, children, ...rest }: FlashProps) {
  const ref = useRef<HTMLElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // 클래스를 직접 붙인다 — 빛나는 중에 다시 바뀌면 리플로를 한 번 거쳐야 애니메이션이 처음부터 돈다.
  // flashKey 가 null 이 되어도 떼지 않는다 — 켜진 빛은 끝까지 보인다
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || flashKey === null || flashKey === undefined) return;
    clearTimeout(timer.current);
    el.classList.remove('sc-flash');
    void el.offsetWidth;
    el.classList.add('sc-flash');
    timer.current = setTimeout(() => el.classList.remove('sc-flash'), FLASH_MS);
  }, [flashKey]);

  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <Tag {...rest} ref={ref as Ref<HTMLDivElement>} className={cx(className)}>
      {children}
    </Tag>
  );
}
