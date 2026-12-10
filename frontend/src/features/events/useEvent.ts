import { useOutletContext } from 'react-router-dom'

import type { OrgEvent } from '@/types/api'

/** The event loaded by EventShell, for its tabs. */
export function useEvent() {
  return useOutletContext<OrgEvent>()
}
