'use client';

import Link from 'next/link';
import { notFound, useParams } from 'next/navigation';

import { ArrowLeft } from 'lucide-react';

import { ParticipantsTab } from '@/features/participants/ParticipantsTab';
import { useStudiesListHref } from '@/features/studies/list-return';
import { useStudyDetail } from '@/features/studies/queries';
import { ApiError } from '@/lib/http';

export default function StudyApplicantsPage() {
  const { id } = useParams<{ id: string }>();
  const studyId = /^\d+$/.test(id) ? Number(id) : NaN;
  if (!Number.isSafeInteger(studyId) || studyId <= 0) notFound();
  const study = useStudyDetail(studyId);
  const listHref = useStudiesListHref();

  return (
    <div>
      <Link href={listHref} className='inline-flex items-center gap-1.5 type-label-lg text-brand hover:underline'>
        <ArrowLeft size={15} aria-hidden /> 스터디 관리
      </Link>
      <h1 className='mb-6 mt-3 type-headline-md'>
        {study.data?.title ? `${study.data.title} 신청자` : '스터디 신청자'}
      </h1>
      {/* 클럽 기수인지 알아야 탭을 그린다 — 먼저 그리면 클럽에 없는 반 화면이 잠깐 보인다 */}
      {study.isPending ? (
        <p className='py-10 text-center type-body-sm text-fg-muted'>불러오는 중…</p>
      ) : study.data ? (
        <ParticipantsTab key={studyId} studyId={studyId} club={study.data.studyKind === 'CLUB'} />
      ) : (
        <p role='alert' className='py-10 text-center type-body-sm text-fg-secondary'>
          {study.error instanceof ApiError && study.error.status === 404
            ? '스터디를 찾을 수 없습니다.'
            : (study.error?.message ?? '스터디를 불러오지 못했습니다.')}
        </p>
      )}
    </div>
  );
}
