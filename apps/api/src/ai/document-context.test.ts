import { expect, it } from 'vitest';
import { selectDocumentExcerpts } from './document-context.js';

it('keeps large-document status headings, neighboring rows and table headers within a bounded request', () => {
  const filler = 'Background information about service. '.repeat(35);
  const files = [{
    name: 'menu.txt', content: ['CONFIRMED DISHES', ...Array(40).fill(filler), 'UNCONFIRMED SPECIAL:',
      'Seared Duck Breast', 'Wild cherries and thyme', ...Array(20).fill(filler)].join('\n'),
  }, {
    name: 'service.csv', content: ['Dish,Status,Notes', ...Array(45).fill(filler),
      'Squash,Confirmed,Brown butter', 'Risotto,Confirmed,Wild mushrooms', ...Array(20).fill(filler)].join('\n'),
  }, {
    name: 'tables.xlsx', content: '', blocks: [
      { location: 'Sheet “Menu”, row 1', text: 'Dish,Status,Description' },
      ...Array.from({ length: 45 }, (_, index) => ({ location: `Sheet “Menu”, row ${index + 2}`, text: filler })),
      { location: 'Sheet “Menu”, row 47', text: 'Pear Tart,Confirmed,Poached pear' },
    ],
  }];
  const result = selectDocumentExcerpts(files, 'Compare the specials.', ['Duck, squash and pear from the menu']);
  expect(Buffer.byteLength(JSON.stringify(result))).toBeLessThanOrEqual(24_000);
  for (const [index, expected] of [
    ['UNCONFIRMED SPECIAL:', 'Seared Duck Breast', 'Wild cherries and thyme'],
    ['Dish,Status,Notes', 'Squash,Confirmed,Brown butter', 'Risotto,Confirmed,Wild mushrooms'],
    ['Dish,Status,Description', 'Pear Tart,Confirmed,Poached pear'],
  ].entries()) {
    const entry = result[index]!;
    expect(entry.coverage.omittedBlocks).toBeGreaterThan(0);
    expect(entry.coverage.omittedLocations.length).toBeGreaterThan(0);
    expect(entry.excerpts.map(({ text }) => text)).toEqual(expect.arrayContaining(expected));
  }
});
