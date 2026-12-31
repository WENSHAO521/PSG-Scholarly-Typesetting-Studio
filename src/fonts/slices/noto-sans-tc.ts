import ranges from '@fontsource/noto-sans-tc/unicode.json';

const files = import.meta.glob<string>('/node_modules/@fontsource/noto-sans-tc/files/noto-sans-tc-*-{400,700}-normal.woff', { query: '?url', import: 'default', eager: true });
export default { ranges: ranges as Record<string, string>, files };
