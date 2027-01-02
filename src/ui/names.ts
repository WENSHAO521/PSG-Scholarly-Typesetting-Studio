import { useCallback } from 'react';
import { useT, type MessageKey } from '../i18n';
import { isPreset } from '../master/presets';

/** Built-in masters, those of Phase 03 included, have a name in every interface language. */
export function useTemplateName() {
  const t = useT();
  return useCallback((template: { id: string; name: string }) => (isPreset(template.id) ? t(`master.${template.id}` as MessageKey) : template.name), [t]);
}
