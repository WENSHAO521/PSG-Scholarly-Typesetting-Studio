import { useMemo } from 'react';
import { create } from 'zustand';
import { check, type Finding } from '../checks/check';
import { useFonts } from '../fonts/local';
import type { TypesetState } from '../typeset/useTypeset';
import { useEditor } from './store';

/** The pages on screen, for everything beside them that reads them. */
export const useResult = create<TypesetState>(() => ({ result: null, error: null, fontsFailed: false, busy: true }));

/** Problems of the open project. They are as old as the pages on screen. */
export function useFindings(): Finding[] {
  const project = useEditor((s) => s.project);
  const { result, error, fontsFailed } = useResult();
  const families = useFonts((s) => s.families);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- check() reads the added fonts itself
  return useMemo(() => (project ? check(project, result, { error, fontsFailed }) : []), [project, result, error, fontsFailed, families]);
}
