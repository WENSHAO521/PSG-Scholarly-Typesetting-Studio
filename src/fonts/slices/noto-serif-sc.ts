import ranges from '@fontsource/noto-serif-sc/unicode.json';

const files = import.meta.glob<string>('/node_modules/@fontsource/noto-serif-sc/files/noto-serif-sc-*-{400,700}-normal.woff', { query: '?url', import: 'default', eager: true });
export default { ranges: ranges as Record<string, string>, files };
