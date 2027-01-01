import ranges from '@fontsource/noto-serif-kr/unicode.json';

const files = import.meta.glob<string>('/node_modules/@fontsource/noto-serif-kr/files/noto-serif-kr-*-{400,700}-normal.woff', { query: '?url', import: 'default', eager: true });
export default { ranges: ranges as Record<string, string>, files };
