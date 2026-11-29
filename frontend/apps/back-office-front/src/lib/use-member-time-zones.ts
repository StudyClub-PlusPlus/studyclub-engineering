import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';

import { http } from './http';
import { getUser } from '@/features/auth/auth';

const candidates = z.object({ items: z.array(z.object({ timeZone: z.string(), memberCount: z.number() })) });
export function useMemberTimeZones(pageEntry = false) {
  return useQuery({
    queryKey: ['member-time-zones', getUser()?.id],
    queryFn: async () =>
      (await http('/api/admin/member-time-zones', candidates)).items
        .filter((item) => item.memberCount > 0)
        .map((item) => item.timeZone),
    staleTime: 0,
    refetchOnMount: pageEntry ? 'always' : false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}
