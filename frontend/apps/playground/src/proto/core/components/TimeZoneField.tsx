'use client';

import type { ComponentProps } from 'react';
import { TimeZoneField as SharedField } from '@studyclub/ui';

export { zoneName } from '@studyclub/ui';
export { ZONES } from '@core/lib/zones';

export function TimeZoneField(props: ComponentProps<typeof SharedField>) {
  return <SharedField annotation='3' prioritizeCountries={false} {...props} />;
}
