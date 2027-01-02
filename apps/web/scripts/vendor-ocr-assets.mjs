/**
 * Copies the text recogniser's networks onto our own origin.
 *
 * Authority: docs/specs/12 §12.x · M10A.6B §5, §7, §38 ·
 * docs/architecture/DOCUMENT_PROCESSING_ENGINE_DECISION.md
 *
 * The page that fetches them has a student's marks open in it, so they are
 * served from here and never from a CDN: no third party learns when a student
 * reads a result, and the feature works offline.
 *
 * PaddleOCR's PP-OCRv4 detection and recognition networks (Apache-2.0), as
 * packaged for ONNX Runtime by `@gutenye/ocr-models` (MIT). The version is
 * pinned and its hash is in pnpm-lock.yaml. `public/ocr/` is gitignored: npm
 * holds the canonical copy. The runtime's own WebAssembly file is emitted by the
 * Vite build, not copied here.
 *
 * Runs from `prebuild` and `predev`, and is idempotent.
 */
import { copyFile, mkdir, readdir, rm, stat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FROM = join(WEB, 'node_modules/@gutenye/ocr-models/assets');
const OUT = join(WEB, 'public/ocr');
const FILES = {
  'detect.onnx': 'ch_PP-OCRv4_det_infer.onnx',
  'recognise.onnx': 'ch_PP-OCRv4_rec_infer.onnx',
  'characters.txt': 'ppocr_keys_v1.txt',
};

const sizeOf = async (path) => (await stat(path).catch(() => ({ size: -1 }))).size;

try {
  await mkdir(OUT, { recursive: true });
  // Whatever an earlier recogniser left here would otherwise ship in the APK.
  for (const file of await readdir(OUT)) if (!(file in FILES)) await rm(join(OUT, file));
  for (const [to, from] of Object.entries(FILES)) {
    const size = await sizeOf(join(FROM, from));
    if (size < 0) throw new Error(`missing recogniser file: ${from}`);
    const present = size === (await sizeOf(join(OUT, to)));
    if (!present) await copyFile(join(FROM, from), join(OUT, to));
    console.log(`  ${present ? 'present' : 'copied '}  ${(size / 1048576).toFixed(2)} MB  ${to}`);
  }
} catch (error) {
  console.error('Could not vendor the OCR assets:', error.message);
  process.exit(1);
}
