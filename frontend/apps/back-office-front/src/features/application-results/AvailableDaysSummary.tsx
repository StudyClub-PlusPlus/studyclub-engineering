import { Button, HelpPopover } from '@studyclub/ui';

import { tallyDays } from '@/features/application-results/answers';
import { TallyList } from '@/features/application-results/QuestionSummary';
import type { ApplicationResult } from '@/features/application-results/types';

export function AvailableDaysSummary({
  applications,
  onOpenCrew,
}: {
  applications: ApplicationResult[];
  onOpenCrew: () => void;
}) {
  const tallies = tallyDays(applications);
  const maximum = Math.max(1, ...tallies.map(({ count }) => count));
  return (
    <section className='card min-w-0 p-5' aria-label='참여 가능한 요일'>
      <div className='mb-4 flex flex-wrap items-center justify-between gap-2'>
        <h3 className='flex items-center gap-1.5 font-semibold'>
          참여 가능한 요일
          <HelpPopover label='참여 가능한 요일 설명'>
            크루가 고른 현지 요일 그대로 셉니다. 시차는 반영하지 않습니다. 시차를 반영한 함께 모일 시간은 신청자 탭에서
            봅니다.
          </HelpPopover>
        </h3>
        <Button variant='tertiary' size='sm' onClick={onOpenCrew}>
          함께 모일 시간 보기
        </Button>
      </div>
      <TallyList tallies={tallies} maximum={maximum} emphasizeMax />
    </section>
  );
}
