'use client';

import { useState } from 'react';

import { Button } from '@studyclub/ui';

import { copyStudyForm, EMPTY_FORM } from './form-schema';
import { StudyCreateDialog } from './StudyCreateDialog';
import type { ApiStudyDetail } from './types';

export function CopyStudyButton({ detail, guard }: { detail: ApiStudyDetail; guard: (open: () => void) => void }) {
  const [initial, setInitial] = useState<ReturnType<typeof copyStudyForm> | null>(null);
  return (
    <>
      <Button size='sm' variant='secondary' onClick={() => guard(() => setInitial(copyStudyForm(detail)))}>
        스터디 복제
      </Button>
      <StudyCreateDialog
        open={initial !== null}
        onClose={() => setInitial(null)}
        initial={initial ?? EMPTY_FORM}
        title='스터디 복제'
      />
    </>
  );
}
