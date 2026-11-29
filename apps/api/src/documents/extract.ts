import { createRequire } from 'node:module';
import { dirname, join, sep } from 'node:path';
import { parse } from 'csv-parse/sync';
import { XMLParser } from 'fast-xml-parser';
import { fromBuffer, type Entry } from 'yauzl';
import type { DocumentFormat, DocumentBlock } from '@the-pocket/shared';

const MAX_ARCHIVE = 16 * 1024 * 1024;
const MAX_PART = 4 * 1024 * 1024;
const MAX_ROWS = 300;
const MAX_COLUMNS = 40;
const MAX_TEXT = 50_000;
export const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024;

type Xml = { [key: string]: Xml | Xml[] | string | undefined };
type Node = Xml | string | undefined;
const nodes = (node: Node | Xml[]): Node[] => Array.isArray(node) ? node : node === undefined ? [] : [node];
const obj = (node: Node): Xml => typeof node === 'object' && node !== null ? node : {};
const field = (node: Node, key: string) => obj(node)[key] as Node;
const str = (node: Node): string => typeof node === 'string' ? node : typeof obj(node)['#text'] === 'string' ? String(obj(node)['#text']) : '';
const clean = (text: string) => text.replace(/[^\P{Cc}\t\r\n]/gu, '').trim();

export class DocumentError extends Error {}

function unzip(bytes: Buffer, wanted: (name: string) => boolean) {
  return new Promise<Map<string, Buffer>>((resolve, reject) => {
    fromBuffer(bytes, { lazyEntries: true, validateEntrySizes: true }, (openError, zip) => {
      if (openError || !zip) return reject(new DocumentError('The Office archive is malformed.'));
      const result = new Map<string, Buffer>();
      const encountered = new Set<string>();
      let total = 0;
      const fail = (message: string) => { zip.close(); reject(new DocumentError(message)); };
      zip.on('error', () => fail('The Office archive is malformed.'));
      zip.once('end', () => resolve(result));
      zip.on('entry', (entry: Entry) => {
        const name = entry.fileName;
        total += entry.uncompressedSize;
        if (encountered.has(name) || encountered.size >= 240 || total > MAX_ARCHIVE
          || entry.uncompressedSize > MAX_PART || entry.isEncrypted()
          || /(^|\/)vbaProject\.bin$|(^|\/)activeX\//i.test(name)) {
          return fail('The Office archive is encrypted, contains active content, or exceeds extraction limits.');
        }
        encountered.add(name);
        if (!wanted(name)) return zip.readEntry();
        zip.openReadStream(entry, (error, stream) => {
          if (error || !stream) return fail('The Office archive could not be read.');
          const chunks: Buffer[] = [];
          let actual = 0;
          stream.on('error', () => fail('The Office archive could not be read.'));
          stream.on('data', (chunk: Buffer) => {
            actual += chunk.length;
            if (actual > MAX_PART) { stream.destroy(); fail('The Office archive exceeds extraction limits.'); }
            else chunks.push(chunk);
          });
          stream.once('end', () => { result.set(name, Buffer.concat(chunks)); zip.readEntry(); });
        });
      });
      zip.readEntry();
    });
  });
}

function xml(parts: Map<string, Buffer>, path: string, ordered = false): Xml {
  const bytes = parts.get(path);
  if (!bytes) throw new DocumentError('A required Office document part is missing.');
  const source = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  if (/<!DOCTYPE|<!ENTITY/i.test(source)) throw new DocumentError('External XML definitions are unsupported.');
  return new XMLParser({ ignoreAttributes: false, parseTagValue: false, trimValues: false,
    maxNestedTags: 64, processEntities: { maxEntitySize: 64, maxExpansionDepth: 1, maxTotalExpansions: 50_000 }, preserveOrder: ordered }).parse(source, true) as Xml;
}

function wordText(value: unknown, depth = 0): string {
  if (depth > 32 || !Array.isArray(value)) return '';
  return value.map((entry: Record<string, unknown>) => {
    if (typeof entry['#text'] === 'string') return entry['#text'];
    if ('w:tab' in entry) return '\t';
    if ('w:br' in entry) return '\n';
    return Object.entries(entry).filter(([key]) => key !== ':@').map(([, child]) => wordText(child, depth + 1)).join('');
  }).join('');
}

async function word(bytes: Buffer): Promise<DocumentBlock[]> {
  const parts = await unzip(bytes, (name) => name === 'word/document.xml');
  const tree = xml(parts, 'word/document.xml', true) as unknown as Record<string, unknown>[];
  const document = tree.find((item) => 'w:document' in item)?.['w:document'] as Record<string, unknown>[] | undefined;
  const body = document?.find((item) => 'w:body' in item)?.['w:body'] as Record<string, unknown>[] | undefined;
  if (!Array.isArray(body)) throw new DocumentError('The Word document has no readable body.');
  return body.filter((item) => item['w:p'] || item['w:tbl']).slice(0, 300).flatMap((item, index) => {
    if (item['w:p']) {
      const paragraph = item['w:p'] as Record<string, unknown>[];
      const props = JSON.stringify(paragraph.find((entry) => entry['w:pPr']) ?? '');
      const kind = /Heading|Title/i.test(props) ? 'Heading' : /w:numPr/.test(props) ? 'List item' : 'Paragraph';
      return [{ location: `${kind} ${index + 1}`, text: wordText(paragraph) }];
    }
    const table = item['w:tbl'] as Record<string, unknown>[] | undefined;
    return table?.filter((row) => row['w:tr']).slice(0, MAX_ROWS).map((row, rowIndex) => ({
      location: `Table ${index + 1}, row ${rowIndex + 1}`,
      text: JSON.stringify((row['w:tr'] as Record<string, unknown>[]).filter((cell) => cell['w:tc'])
        .slice(0, MAX_COLUMNS).map((cell) => wordText(cell['w:tc']).slice(0, 500))),
    })) ?? [];
  });
}

function excelText(node: Node): string {
  if (typeof node === 'string') return node;
  return nodes(field(node, 't')).map(str).join('') + nodes(field(node, 'r')).map((item) => str(field(item, 't'))).join('');
}
const list = (node: Node, key: string) => nodes(obj(node)[key]);

async function workbook(bytes: Buffer): Promise<DocumentBlock[]> {
  const parts = await unzip(bytes, (name) => /^xl\/(workbook\.xml|sharedStrings\.xml|styles\.xml|_rels\/workbook\.xml\.rels|worksheets\/[^/]+\.xml)$/.test(name));
  const book = obj(xml(parts, 'xl/workbook.xml').workbook as Node);
  const sheets = list(book.sheets as Node, 'sheet');
  if (!sheets.length || sheets.length > 8) throw new DocumentError('Choose a workbook with one to eight worksheets.');
  const rels = list(xml(parts, 'xl/_rels/workbook.xml.rels').Relationships as Node, 'Relationship');
  const strings = parts.has('xl/sharedStrings.xml') ? list(xml(parts, 'xl/sharedStrings.xml').sst as Node, 'si').map(excelText) : [];
  const styles = parts.has('xl/styles.xml') ? obj(xml(parts, 'xl/styles.xml').styleSheet as Node) : {};
  const custom = new Map(list(styles.numFmts as Node, 'numFmt').map((fmt) => [
    str(field(fmt, '@_numFmtId')), str(field(fmt, '@_formatCode')),
  ]));
  const dateStyles = list(styles.cellXfs as Node, 'xf').map((fmt) => {
    const id = str(field(fmt, '@_numFmtId'));
    const format = custom.get(id)?.replace(/"[^"]*"|\\.|\[[^\]]*\]/g, '');
    return [14, 15, 16, 17, 22].includes(Number(id)) || Boolean(format && /[dy]/i.test(format));
  });
  const base = ['1', 'true'].includes(str(field(book.workbookPr as Node, '@_date1904'))) ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
  return sheets.flatMap((sheet) => {
    const rel = rels.find((item) => field(item, '@_Id') === field(sheet, '@_r:id'));
    const target = str(field(rel, '@_Target')).replace(/^\/xl\//, '');
    if (!/^worksheets\/[^/]+\.xml$/.test(target) || field(rel, '@_TargetMode') === 'External') {
      throw new DocumentError('The workbook contains an unsupported worksheet reference.');
    }
    const root = obj(xml(parts, 'xl/' + target).worksheet as Node);
    const rows = list(root.sheetData as Node, 'row');
    if (rows.length > MAX_ROWS) throw new DocumentError('A worksheet exceeds 300 rows.');
    const name = str(field(sheet, '@_name'));
    return rows.map((row, index) => {
      const cells = list(row, 'c');
      if (cells.length > MAX_COLUMNS) throw new DocumentError('A worksheet exceeds 40 cells per row.');
      const values = cells.map((cell) => {
        const coordinate = str(field(cell, '@_r'));
        if (!/^[A-Z]{1,2}[1-9]\d{0,6}$/.test(coordinate)
          || [...coordinate.replace(/\d/g, '')].reduce((col, char) => col * 26 + char.charCodeAt(0) - 64, 0) > MAX_COLUMNS) {
          throw new DocumentError('A worksheet contains cells outside the first 40 columns.');
        }
        const type = str(field(cell, '@_t'));
        const raw = str(field(cell, 'v'));
        const number = Number(raw);
        const formula = field(cell, 'f') !== undefined;
        const date = base + (number + (base < 0 && base === Date.UTC(1899, 11, 30) && number < 60 ? 1 : 0)) * 86400000;
        let value: string | number | boolean | null = raw || null;
        if (type === 's') value = strings[number]?.slice(0, 500) ?? null;
        else if (type === 'inlineStr') value = excelText(field(cell, 'is')).slice(0, 500);
        else if (raw && type === 'b') value = raw === '1';
        else if (raw && (!type || type === 'n') && Number.isFinite(number)) {
          value = dateStyles[Number(field(cell, '@_s'))] && Math.abs(date) <= 8.64e15 ? new Date(date).toISOString() : number;
        }
        return { cell: coordinate, value: typeof value === 'string' ? value.slice(0, 500) : value,
          ...(formula ? { formulaResult: raw ? 'cached' : 'unavailable' } : {}) };
      });
      return { location: `Sheet “${name}”, row ${str(field(row, '@_r')) || index + 1}`, text: JSON.stringify(values) };
    });
  });
}

async function pdf(bytes: Buffer): Promise<DocumentBlock[]> {
  if (!bytes.subarray(0, 5).equals(Buffer.from('%PDF-'))) throw new DocumentError('The file does not have a valid PDF signature.');
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const resources = dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'));
  const task = getDocument({ standardFontDataUrl: join(resources, 'standard_fonts') + sep,
    cMapUrl: join(resources, 'cmaps') + sep, cMapPacked: true, useWorkerFetch: false, data: new Uint8Array(bytes), useSystemFonts: false,
    disableFontFace: true, disableRange: true, disableStream: true, stopAtErrors: true });
  try {
    const document = await task.promise;
    if (await document.getPermissions() !== null) throw new DocumentError('This PDF is encrypted. Upload an authorized unlocked copy.');
    if (document.numPages > 40) throw new DocumentError('Choose a PDF with at most 40 pages.');
    const blocks: DocumentBlock[] = [];
    const unreadable: number[] = [];
    for (let page = 1; page <= document.numPages; page++) {
      const current = await document.getPage(page);
      const contents = await current.getTextContent();
      const text = contents.items.flatMap((item) => 'str' in item ? [item.str + (item.hasEOL ? '\n' : ' ')] : []).join('');
      if (!text.trim()) unreadable.push(page);
      for (let offset = 0; offset < text.length; offset += 900) {
        blocks.push({ location: `Page ${page}`, text: text.slice(offset, offset + 900) });
      }
      current.cleanup();
    }
    if (!blocks.length) throw new DocumentError('This PDF has no selectable text. Run OCR in a trusted local tool or upload a text export.');
    if (unreadable.length) blocks.unshift({ location: 'Extraction note', text: `No selectable text on pages ${unreadable.join(', ')}. Run local OCR if those pages are needed.` });
    return blocks;
  } catch (error) {
    if (error instanceof DocumentError) throw error;
    if (error instanceof Error && error.name === 'PasswordException') throw new DocumentError('This PDF is password-protected. Upload an authorized unlocked copy.');
    throw new DocumentError('The PDF is malformed or its text could not be read.');
  } finally { await task.destroy(); }
}

export async function extractDocument(format: DocumentFormat, bytes: Buffer): Promise<DocumentBlock[]> {
  if (!bytes.length || bytes.length > MAX_DOCUMENT_BYTES) throw new DocumentError('Choose a nonempty document up to 5 MB.');
  let blocks: DocumentBlock[];
  if (format === 'pdf') blocks = await pdf(bytes);
  else if (format === 'docx' || format === 'xlsx') {
    if (!bytes.subarray(0, 4).equals(Buffer.from([80, 75, 3, 4]))) throw new DocumentError('The file does not have a valid Office archive signature.');
    blocks = await (format === 'docx' ? word(bytes) : workbook(bytes));
  } else {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    if (/\p{Cc}/u.test(text.replace(/[\t\r\n]/g, ''))) throw new DocumentError('Choose a valid UTF-8 text document.');
    if (format === 'csv') {
      let rows: string[][];
      try { rows = parse(text, { bom: true, max_record_size: 32_000, skip_empty_lines: true, to: MAX_ROWS + 1 }) as string[][]; }
      catch { throw new DocumentError('The CSV contains malformed quotes, mismatched columns, or an oversized record.'); }
      if (rows.length > MAX_ROWS || (rows[0]?.length ?? 0) > MAX_COLUMNS) throw new DocumentError('CSV files may contain up to 300 rows and 40 columns.');
      blocks = rows.map((row, index) => ({ location: index === 0 ? 'CSV header' : `CSV row ${index + 1}`, text: JSON.stringify(row.map((value) => value.slice(0, 500))) }));
    } else blocks = text.split(/\r\n?|\n/).flatMap((line, i) => (line.match(/[\s\S]{1,900}/g) ?? []).map((part) => ({ location: `Line ${i + 1}`, text: part })));
  }
  let length = 0;
  const kept: DocumentBlock[] = [];
  for (const block of blocks) {
    const text = clean(block.text);
    if (!text) continue;
    if (length + text.length > MAX_TEXT || kept.length >= 500) {
      kept.push({ location: 'Extraction note', text: 'Only the first bounded portion of this document was indexed.' });
      break;
    }
    length += text.length;
    kept.push({ location: block.location, text });
  }
  if (!kept.length) throw new DocumentError('No readable content was found in this document.');
  return kept;
}
