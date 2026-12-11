'use client';

import { notFound } from 'next/navigation';
import { useEffect, useState } from 'react';

import type { Study } from '@studyclub/types';

import { StudyConsole } from './StudyConsole';
import { readReusedDrafts, updateReusedDraft } from '../lib/reused-drafts';

/**
 * 방금 등록한 스터디의 상세 — 목 데이터에 없어 탭 저장소(sessionStorage)에서 읽는다.
 * 일반 스터디와 **같은 상세 화면**을 쓴다. 등록하면 `?tab=form` 으로 와서 신청 폼부터 채운다 (ST-001).
 */
export function DraftStudyConsole({ id }: { id: string }) {
  const [study, setStudy] = useState<Study | null>();
  useEffect(() => {
    setStudy(readReusedDrafts().find((candidate) => String(candidate.study_id) === id) ?? null);
  }, [id]);
  if (study === undefined) return null;
  if (!study) notFound();
  const current = study;
  return (
    <StudyConsole
      study={current}
      onSaveForm={(patch) => {
        const updated = { ...current, ...patch };
        updateReusedDraft(updated);
        setStudy(updated);
      }}
    />
  );
}
