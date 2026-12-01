import type { AdvisorDocument, DocumentBlock } from '@the-pocket/shared';

export type IndexedDocument = AdvisorDocument & { uploadedAt?: string; blocks?: DocumentBlock[] | null };
const CONTEXT_BYTES = 24_000;
const words = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [];
const generic = new Set(words('the and what for with from this that please review summarize compare menu document file attached dishes caption captions instagram'));
const heading = (text: string) => text.length <= 140 && (
  /^(?:\s*#+\s|\s*\[)|:\s*$/.test(text) ||
  /^(?:(?:confirmed|unconfirmed|pending|provisional|tentative|approved|draft|not confirmed|not approved)\b[^—–.,;]{0,100})$/i.test(text.trim()) ||
  (/\p{Lu}/u.test(text) && text === text.toUpperCase() && !text.startsWith('['))
);
function indexDocument(file: IndexedDocument) {
  return file.blocks ?? file.content.split(/\r\n?|\n/).map((text, index) => ({
    location: index === 0 && /\.csv$/i.test(file.name) ? 'CSV header' : `Line ${index + 1}`, text,
  }));
}

function rankedSections(blocks: DocumentBlock[], current: Set<string>, earlier: Set<string>, pages: Set<string>) {
  const sections: { indexes: number[]; score: number; start: number; depth: number }[] = [];
  let context: number[] = [];
  let status: number | undefined;
  let table = '';
  let depth = 0;
  let group: number[] = [];
  function flush() {
    if (!group.length) return;
    const indexes = [...new Set([...context, ...(status === undefined ? [] : [status]), ...group])];
    const terms = new Set(words(indexes.map((index) => blocks[index]!.text).join(' ')));
    const score = [...terms].reduce((total, word) => total + (current.has(word) ? 4 : earlier.has(word) ? 1 : 0), 0)
      + (group.some((index) => pages.has(blocks[index]!.location)) ? 1000 : 0);
    sections.push({ indexes, score, start: group[0]!, depth: depth++ });
    group = [];
  }
  for (const [index, block] of blocks.entries()) {
    const tableKey = /^(CSV)(?: header| row \d+)$/.exec(block.location)?.[1]
      ?? /^(Table \d+|Sheet .+), row \d+$/.exec(block.location)?.[1] ?? '';
    if (tableKey && tableKey !== table) {
      flush();
      depth = 0;
      context = [...context.filter((prior) => !/^(CSV|Table |Sheet )/.test(blocks[prior]!.location)), index];
    }
    table = tableKey;
    const isHeading = /^(Heading|Title)\b/i.test(block.location) || (!tableKey && heading(block.text));
    if (isHeading) {
      flush();
      depth = 0;
      if (/\b(?:confirmed|unconfirmed|pending|provisional|tentative|approved|draft)\b/i.test(block.text)) status = index;
      context = [index];
    } else if (block.location.startsWith('Page ') && /(?:^|\n)\s*(?:unconfirmed|confirmed|pending|tentative|not approved)\b/i.test(block.text)) {
      flush();
      status = index;
    }
    group.push(index);
    if (group.length >= 5) flush();
  }
  flush();
  return sections.sort((a, b) => b.score - a.score || a.depth - b.depth || a.start - b.start);
}

export function selectDocumentExcerpts(files: IndexedDocument[], question: string, priorQuestions: string[] = []) {
  const current = new Set(words(question).filter((word) => !generic.has(word)));
  const earlier = new Set(words(priorQuestions.join(' ')).filter((word) => !generic.has(word)));
  const pages = new Set([...question.matchAll(/(?:page|p\.)\s*(\d+)/gi)].map((m) => `Page ${m[1]}`));
  const indexed = files.map(indexDocument);
  const allocation = Math.floor(CONTEXT_BYTES / Math.max(1, files.length));
  const sizes = indexed.map((blocks) => Buffer.byteLength(JSON.stringify(blocks)));
  const allowances = files.map(({ name, uploadedAt }) => allocation - 258
    - Buffer.byteLength(JSON.stringify({ name, uploadedAt, coverage: { omittedBlocks: 10000, omittedLocations: [] }, excerpts: [] })));
  const unused = sizes.reduce((sum, size, index) => sum + Math.max(0, allowances[index]! - size), 0);
  const additional = Math.floor(unused / Math.max(1, sizes.filter((size, index) => size > allowances[index]!).length));
  return files.map(({ name, uploadedAt }, fileIndex) => {
    const blocks = indexed[fileIndex]!;
    const size = sizes[fileIndex]!;
    const base = allowances[fileIndex]!;
    const allowance = base + (size > base ? additional : 0);
    const selected = new Set<number>();
    if (size <= allowance) blocks.forEach((_, index) => selected.add(index));
    else {
      let bytes = 2;
      for (const [index, block] of blocks.entries()) {
        if (block.location !== 'Extraction note') continue;
        selected.add(index);
        bytes += Buffer.byteLength(JSON.stringify(block)) + 1;
      }
      for (const section of rankedSections(blocks, current, earlier, pages)) {
        const fresh = section.indexes.filter((index) => !selected.has(index));
        const cost = fresh.reduce((sum, index) => sum + Buffer.byteLength(JSON.stringify(blocks[index])) + 1, 0);
        if (bytes + cost > allowance) continue;
        fresh.forEach((index) => selected.add(index));
        bytes += cost;
      }
    }
    const omissions: string[] = [];
    for (let index = 0; index < blocks.length; index++) {
      if (selected.has(index)) continue;
      const start = index;
      while (index + 1 < blocks.length && !selected.has(index + 1)) index++;
      const label = start === index ? blocks[start]!.location : `${blocks[start]!.location} through ${blocks[index]!.location}`;
      if (omissions.length < 5 && Buffer.byteLength(JSON.stringify([...omissions, label])) <= 250) omissions.push(label);
    }
    return {
      name, uploadedAt,
      coverage: { omittedBlocks: blocks.length - selected.size, omittedLocations: omissions },
      excerpts: blocks.filter((_, index) => selected.has(index)),
    };
  });
}
