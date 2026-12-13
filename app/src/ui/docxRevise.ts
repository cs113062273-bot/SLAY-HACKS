/**
 * The reader's own Word file with each approved correction written in as a tracked change (w:del / w:ins by
 * "BibWarden"), so formatting, styles, figures and comments stay as they were and every change can be accepted or
 * rejected in Word. Only the changed words are marked: a correction is reduced to its word-level deletions and
 * insertions against the original sentence. Runs are split at those boundaries and keep their own formatting.
 * An approved citation change also adds the new work to the reference list as an inserted paragraph.
 */
import { wordDiff } from '../core/claimRepair';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

interface Piece { run: Element; t: Element; start: number; end: number }

/** The paragraph's visible text and its splittable runs, by character offset (deleted text excluded). */
function read(p: Element): { text: string; pieces: Piece[] } {
  const out: Piece[] = [];
  let at = 0;
  let all = '';
  const walk = (node: Element) => {
    for (const child of Array.from(node.children)) {
      if (child.namespaceURI !== W) continue;
      if (child.localName === 'p' || child.localName === 'del' || child.localName === 'moveFrom') continue;
      if (child.localName !== 'r') { walk(child); continue; }
      const texts = Array.from(child.children).filter((x) => x.namespaceURI === W && x.localName === 't');
      // a run holding exactly one text node (and formatting) can be split; anything else counts as its text but stays whole
      const plain = texts.length === 1 && Array.from(child.children).every((x) => x.localName === 't' || x.localName === 'rPr');
      const text = texts.map((x) => x.textContent ?? '').join('');
      if (plain) out.push({ run: child, t: texts[0], start: at, end: at + text.length });
      at += text.length;
      all += text;
    }
  };
  walk(p);
  return { text: all, pieces: out };
}
const runsOf = (p: Element) => read(p).pieces;

/** Split the run holding `offset` so that a run boundary falls exactly there. */
function splitAt(p: Element, offset: number) {
  for (const x of runsOf(p)) {
    if (offset <= x.start || offset >= x.end) continue;
    const text = x.t.textContent ?? '';
    const k = offset - x.start;
    const clone = x.run.cloneNode(true) as Element;
    const ct = clone.getElementsByTagNameNS(W, 't')[0];
    x.t.textContent = text.slice(0, k);
    ct.textContent = text.slice(k);
    x.t.setAttribute('xml:space', 'preserve');
    ct.setAttribute('xml:space', 'preserve');
    x.run.parentNode!.insertBefore(clone, x.run.nextSibling);
    return;
  }
}

export interface DocxChange { original: string; corrected: string }

/** Mark one correction in the first paragraph that contains its sentence. Returns false if no paragraph does. */
function markChange(doc: Document, paras: Element[], change: DocxChange, ids: { next: number; date: string }): boolean {
  const words = change.original.trim().split(/\s+/);
  const pattern = new RegExp(words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+'));
  for (const p of paras) {
    const m = pattern.exec(read(p).text);
    if (!m) continue;
    // character span of each original word in the paragraph text
    const spans: [number, number][] = [];
    for (const w of m[0].matchAll(/\S+/g)) spans.push([m.index + w.index!, m.index + w.index! + w[0].length]);
    if (spans.length !== words.length) return false;
    const dels: [number, number][] = [];
    const inss: { at: number; text: string }[] = [];
    let wi = 0;
    for (const d of wordDiff(change.original, change.corrected)) {
      const n = d.text.split(/\s+/).filter(Boolean).length;
      if (d.kind === 'same') wi += n;
      else if (d.kind === 'del') {
        // take one neighbouring space with the words, so the remaining text stays evenly spaced
        dels.push(wi + n < spans.length ? [spans[wi][0], spans[wi + n][0]] : [wi > 0 ? spans[wi - 1][1] : spans[wi][0], spans[wi + n - 1][1]]);
        wi += n;
      } else inss.push(wi < spans.length ? { at: spans[wi][0], text: `${d.text} ` } : { at: spans[spans.length - 1][1], text: ` ${d.text}` });
    }
    for (const at of [...dels.flat(), ...inss.map((x) => x.at)].sort((a, b) => b - a)) splitAt(p, at);
    const stamp = (el: Element) => {
      el.setAttributeNS(W, 'w:id', String(ids.next++));
      el.setAttributeNS(W, 'w:author', 'BibWarden');
      el.setAttributeNS(W, 'w:date', ids.date);
      return el;
    };
    const pieces = runsOf(p);
    for (const [a, b] of dels) {
      const inside = pieces.filter((x) => x.start >= a && x.end <= b && x.end > x.start);
      if (!inside.length) continue;
      const del = stamp(doc.createElementNS(W, 'w:del'));
      inside[0].run.parentNode!.insertBefore(del, inside[0].run);
      for (const x of inside) {
        const dt = doc.createElementNS(W, 'w:delText');
        dt.setAttribute('xml:space', 'preserve');
        dt.textContent = x.t.textContent;
        x.run.replaceChild(dt, x.t);
        del.appendChild(x.run);
      }
    }
    for (const { at, text } of inss) {
      // the inserted words take the formatting of the run they follow (or precede, at the start)
      const after = pieces.find((x) => x.start === at) ?? null;
      const before = [...pieces].reverse().find((x) => x.end === at) ?? after ?? pieces[0];
      if (!before) continue;
      const run = doc.createElementNS(W, 'w:r');
      const rPr = before.run.getElementsByTagNameNS(W, 'rPr')[0];
      if (rPr) run.appendChild(rPr.cloneNode(true));
      const t = doc.createElementNS(W, 'w:t');
      t.setAttribute('xml:space', 'preserve');
      t.textContent = text;
      run.appendChild(t);
      const ins = stamp(doc.createElementNS(W, 'w:ins'));
      ins.appendChild(run);
      // before the next kept run, which puts it after a deletion ending here ("old → new"); a run already moved into
      // a deletion is placed by its w:del
      const outer = (r: Element) => ((r.parentNode as Element).localName === 'del' ? (r.parentNode as Element) : r);
      if (after) outer(after.run).parentNode!.insertBefore(ins, outer(after.run));
      else outer(before.run).parentNode!.insertBefore(ins, outer(before.run).nextSibling);
    }
    return true;
  }
  return false;
}

const LABEL = /^\s*[[(]?\d+[\].):]?\s+/;

/**
 * Add a bibliography entry as a tracked paragraph after the paragraph holding `after`, with that paragraph's style
 * and run formatting. A list numbered by Word itself shows no label in its text, so none is written.
 */
function addParagraph(doc: Document, paras: Element[], ref: DocxReference, ids: { next: number; date: string }): boolean {
  const key = ref.after.replace(LABEL, '').trim().split(/\s+/).slice(0, 8);
  const pattern = new RegExp(key.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+'));
  const host = [...paras].reverse().find((p) => pattern.test(read(p).text));
  if (!host) return false;
  const stamp = (el: Element) => {
    el.setAttributeNS(W, 'w:id', String(ids.next++));
    el.setAttributeNS(W, 'w:author', 'BibWarden');
    el.setAttributeNS(W, 'w:date', ids.date);
    return el;
  };
  const p = doc.createElementNS(W, 'w:p');
  const pPr = (host.getElementsByTagNameNS(W, 'pPr')[0]?.cloneNode(true) as Element | undefined) ?? doc.createElementNS(W, 'w:pPr');
  // the paragraph mark itself is inserted, so rejecting the change removes the whole entry
  let markRPr = Array.from(pPr.children).find((x) => x.localName === 'rPr');
  if (!markRPr) markRPr = pPr.appendChild(doc.createElementNS(W, 'w:rPr'));
  markRPr.appendChild(stamp(doc.createElementNS(W, 'w:ins')));
  p.appendChild(pPr);
  const run = doc.createElementNS(W, 'w:r');
  const rPr = read(host).pieces[0]?.run.getElementsByTagNameNS(W, 'rPr')[0];
  if (rPr) run.appendChild(rPr.cloneNode(true));
  const t = doc.createElementNS(W, 'w:t');
  t.setAttribute('xml:space', 'preserve');
  t.textContent = LABEL.test(read(host).text) ? ref.text : ref.text.replace(LABEL, '');
  run.appendChild(t);
  const ins = stamp(doc.createElementNS(W, 'w:ins'));
  ins.appendChild(run);
  p.appendChild(ins);
  host.parentNode!.insertBefore(p, host.nextSibling);
  return true;
}

export interface DocxReference { after: string; text: string }

export async function revisedDocx(source: ArrayBuffer, changes: DocxChange[], references: DocxReference[] = []): Promise<{ blob: Blob; applied: number }> {
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(source);
  const file = zip.file('word/document.xml');
  if (!file) throw new Error('This file has no Word document body.');
  const doc = new DOMParser().parseFromString(await file.async('string'), 'application/xml');
  const paras = Array.from(doc.getElementsByTagNameNS(W, 'p'));
  const ids = { next: 7001, date: new Date().toISOString().replace(/\.\d+Z$/, 'Z') };
  let applied = 0;
  for (const change of changes) if (markChange(doc, paras, change, ids)) applied++;
  // later entries go after earlier ones: each is inserted right after the same host, so add them in reverse
  for (const ref of [...references].reverse()) if (addParagraph(doc, paras, ref, ids)) applied++;
  zip.file('word/document.xml', new XMLSerializer().serializeToString(doc));
  return { blob: await zip.generateAsync({ type: 'blob', mimeType: DOCX_MIME }), applied };
}
