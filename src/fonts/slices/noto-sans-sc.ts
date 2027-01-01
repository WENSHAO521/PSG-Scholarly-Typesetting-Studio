import ranges from '@fontsource/noto-sans-sc/unicode.json';

const files = import.meta.glob<string>('/node_modules/@fontsource/noto-sans-sc/files/noto-sans-sc-*-{400,700}-normal.woff', { query: '?url', import: 'default', eager: true });
export default { ranges: ranges as Record<string, string>, files };
