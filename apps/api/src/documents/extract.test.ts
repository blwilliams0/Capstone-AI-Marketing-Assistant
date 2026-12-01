import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { extractDocument } from './extract.js';

const fixture = (file: string) => readFile(new URL('./fixtures/' + file, import.meta.url));

it('extracts PDF pages with location and rejects a PDF with no selectable text', async () => {
  const blocks = await extractDocument('pdf', await fixture('fictional-menu.pdf'));
  expect(blocks).toEqual([
    { location: 'Page 1', text: 'Fictional Citrus Menu' },
    { location: 'Page 2', text: 'Page two: Quince tart 14' },
  ]);
  await expect(extractDocument('pdf', await fixture('unreadable.pdf'))).rejects.toThrow(/OCR/);
  await expect(extractDocument('pdf', Buffer.from('not a pdf'))).rejects.toThrow(/signature/);
});

it('preserves Word headings, paragraphs and table cell relationships', async () => {
  expect(await extractDocument('docx', await fixture('fictional-plan.docx'))).toEqual([
    { location: 'Heading 1', text: 'Fictional Launch Plan' },
    { location: 'Paragraph 2', text: 'Test a quiet weekday feature.' },
    { location: 'Table 3, row 1', text: '["Channel","Email"]' },
  ]);
});

it('preserves Excel worksheets, zero, blank and cached versus unavailable formulas', async () => {
  const blocks = await extractDocument('xlsx', await fixture('fictional-kpis.xlsx'));
  expect(blocks.map((block) => block.location)).toEqual(['Sheet “Week One”, row 1', 'Sheet “Week One”, row 2', 'Sheet “Notes”, row 1']);
  expect(JSON.parse(blocks[1]!.text)).toEqual([
    { cell: 'A2', value: 'Email' }, { cell: 'B2', value: 0 }, { cell: 'C2', value: null },
    { cell: 'D2', value: 0, formulaResult: 'cached' }, { cell: 'E2', value: null, formulaResult: 'unavailable' },
  ]);
});

it('parses UTF-8 text and quoted multiline CSV without coercing fields', async () => {
  expect(await extractDocument('txt', await fixture('fictional-notes.txt'))).toContainEqual({ location: 'Line 2', text: 'Test the quince campaign.' });
  const blocks = await extractDocument('csv', await fixture('fictional-counts.csv'));
  expect(JSON.parse(blocks[1]!.text)).toEqual(['Email', 'line one, with comma\r\nline "two"', '0']);
  expect(JSON.parse(blocks[2]!.text)).toEqual(['Social', '', '']);
  await expect(extractDocument('csv', Buffer.from('a,b\n"unterminated'))).rejects.toThrow(/malformed/);
  await expect(extractDocument('csv', Buffer.from('a\n' + 'b\n'.repeat(301)))).rejects.toThrow(/300 rows/);
});

it('rejects oversized uploads, compressed expansion and malformed Office archives', async () => {
  await expect(extractDocument('docx', await fixture('oversized.docx'))).rejects.toThrow(/limits/);
  await expect(extractDocument('docx', Buffer.from([80, 75, 3, 4, 1, 2]))).rejects.toThrow(/malformed/);
  await expect(extractDocument('txt', Buffer.alloc(5 * 1024 * 1024 + 1))).rejects.toThrow(/5 MB/);
});
