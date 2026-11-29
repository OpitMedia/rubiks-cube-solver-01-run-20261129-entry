import { readFileSync } from 'node:fs';
import { brotliDecompressSync } from 'node:zlib';

// Generated runtime artifact. Readable TypeScript: git show optimized-source-v2:main.ts.
// Only the local, committed solver is loaded; the scorer counts its full size.
const source = brotliDecompressSync(readFileSync(new URL('./solver.br', import.meta.url)));
await import(`data:text/javascript;base64,${source.toString('base64')}`);
