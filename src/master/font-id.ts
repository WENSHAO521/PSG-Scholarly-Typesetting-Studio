import { z } from 'zod';

export const FONT_IDS = ['source-serif', 'eb-garamond', 'source-sans', 'termes', 'pagella', 'charis', 'heros', 'heros-condensed'] as const;
export type BuiltInFont = (typeof FONT_IDS)[number];
/** A bundled font, or `local:` and the family name of a font the user added. The file itself is never part of a project. */
export const fontIdSchema = z.union([z.enum(FONT_IDS), z.templateLiteral(['local:', z.string().min(1).max(200)])]);
export type FontId = z.infer<typeof fontIdSchema>;
