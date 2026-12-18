import { StudyBrowser } from '@core/components/StudyBrowser';
import { getStudies, getOperatorMap, type Locale } from '@core/lib/content';
import { m } from '@core/lib/i18n';

import { SPEC } from './spec';
import { ScreenSpecRegistrar } from '@/proto/annotate';

const STATUS_RANK: Record<string, number> = { recruiting: 0, ongoing: 1, closed: 2 };

export default async function StudiesPage({
  params,
}: {
  params: Promise<{ locale: Locale }>;
}) {
  const { locale } = await params;
  const [studies, leads] = await Promise.all([getStudies(), getOperatorMap()]);

  const sorted = [...studies].sort(
    (a, b) => (STATUS_RANK[a.status] ?? 9) - (STATUS_RANK[b.status] ?? 9) || (a.order ?? 99) - (b.order ?? 99),
  );

  return (
    <div className='mx-auto max-w-6xl px-6 pb-14 pt-6'>
      <ScreenSpecRegistrar spec={SPEC} />
      <h1 className='mb-6 type-headline-md text-fg'>{m('studies.title', locale)}</h1>
      <StudyBrowser
        studies={sorted}
        locale={locale}
        leads={leads}
      />
    </div>
  );
}
