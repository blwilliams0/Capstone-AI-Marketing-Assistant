import { parentPort, workerData } from 'node:worker_threads';
import { extractDocument, DocumentError } from './extract.js';

try {
  parentPort!.postMessage({ blocks: await extractDocument(workerData.format, Buffer.from(workerData.bytes)) });
} catch (error) {
  parentPort!.postMessage({ error: error instanceof DocumentError ? error.message : 'The document is malformed or unsupported.' });
}
