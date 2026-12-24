import { useLayoutEffect, useRef, useState } from 'react';

/** the label of an open thread: a claim phrase the shown source never states */
export const missingLabel = (phrase: string) => {
  const n = phrase.match(/\d+(?:[.,]\d+)?%?/)?.[0];
  return n ? `No ${n} in the source` : 'Not in these passages';
};

/** a lane just under the paragraph the word sits in, so threads run beneath the text, not through it */
const lane = (from: HTMLElement, box: DOMRect, n: number) =>
  (from.closest('p') ?? from).getBoundingClientRect().bottom - box.top + 12 + n * 9;

/** down from the word, along the lane, then into the target's margin */
function route(sx: number, sy: number, y: number, ex: number, ey: number) {
  const r = 9;
  const turn = Math.max(sx + 2 * r, ex - Math.min(70, Math.max(30, (ex - sx) * 0.3)));
  return `M${sx} ${sy} V${y - r} Q${sx} ${y} ${sx + r} ${y} H${turn} C${(turn + ex) / 2 + 10} ${y} ${(turn + ex) / 2 - 10} ${ey} ${ex} ${ey}`;
}

/** margin to margin across the gutter: for side-by-side passages, so the thread never cuts or underlines a word */
function gutterRoute(sx: number, sy: number, ex: number, ey: number) {
  const k = Math.max(8, (ex - sx) / 2);
  return `M${sx} ${sy} C${sx + k} ${sy} ${ex - k} ${ey} ${ex} ${ey}`;
}

type Line = { d: string; key: string; active: boolean; start?: boolean; open?: { x: number; y: number; label: string } };

/**
 * Ink threads between words, drawn over the parent element. Every element in it with
 * `data-thread-from="id"` is joined to each element with `data-thread-to~="id"`.
 * A from-word with no target is drawn as an open thread that ends at the
 * `[data-thread-dock]` element, labelled with `data-thread-missing`.
 */
export function Threads({ active, solo, hug, deps }: { active?: string; solo?: boolean; hug?: boolean; deps: unknown[] }) {
  const svg = useRef<SVGSVGElement>(null);
  const [lines, setLines] = useState<Line[]>([]);
  useLayoutEffect(() => {
    const host = svg.current?.parentElement;
    if (!host) return;
    const draw = () => {
      const box = host.getBoundingClientRect();
      const dock = host.querySelector<HTMLElement>('[data-thread-dock]')?.getBoundingClientRect();
      const out: Line[] = [];
      let open = 0;
      host.querySelectorAll<HTMLElement>('[data-thread-from]').forEach((from, n) => {
        const id = from.dataset.threadFrom!;
        // a phrase that wraps leaves from its last line, so the thread never crosses its own words
        const rects = from.getClientRects();
        const a = rects[rects.length - 1];
        if (!a?.width) return;
        const sx = a.left + a.width / 2 - box.left;
        const sy = a.bottom - box.top + 3;
        const targets = [...host.querySelectorAll<HTMLElement>(`[data-thread-to~="${CSS.escape(id)}"]`)].filter((t) => t.getBoundingClientRect().width);
        const on = active === undefined || active === id;
        if (solo && !on) return;
        for (const [k, t] of targets.entries()) {
          const b = t.getBoundingClientRect();
          // arrive at the passage's margin on the marked line, not across its words
          const ex = (t.closest('li, p') ?? t).getBoundingClientRect().left - box.left - 4;
          const ey = Math.min(b.top + 13, b.top + b.height / 2) - box.top;
          // hug: leave from the margin of the marked line, as threads arrive at the target's margin
          const d = hug
            ? gutterRoute((from.closest('p') ?? from).getBoundingClientRect().right - box.left + 4, a.top + a.height / 2 - box.top, ex, ey)
            : route(sx, sy, lane(from, box, n), ex, ey);
          out.push({ key: `${n}-${k}`, active: on, d, start: hug });
        }
        if (!targets.length && dock && from.dataset.threadMissing) {
          const ex = dock.left - box.left + 22;
          const ey = dock.bottom - box.top - 38 - open++ * 40;
          out.push({ key: `${n}-open`, active: on, open: { x: ex, y: ey, label: from.dataset.threadMissing },
            d: route(sx, sy, lane(from, box, n), ex, ey) });
        }
      });
      setLines(out);
    };
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(host);
    host.querySelectorAll('[data-thread-dock], .pane').forEach((el) => observer.observe(el));
    window.addEventListener('resize', draw);
    const late = setTimeout(draw, 350); // after fonts and the circle animation settle
    return () => { observer.disconnect(); window.removeEventListener('resize', draw); clearTimeout(late); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, solo, hug, ...deps]);
  return (
    <svg ref={svg} className="threads" aria-hidden="true">
      {lines.map((l) => (
        <g key={l.key + l.d.length} className={l.active ? 'on' : 'off'}>
          <path className="halo" d={l.d} />
          <path className="ink" d={l.d} pathLength={1} />
          {l.start && <circle r={3.2} cx={l.d.split(' ')[0].slice(1)} cy={l.d.split(' ')[1]} />}
          {l.open ? <g transform={`translate(${l.open.x},${l.open.y})`} className="open-end">
            <path d="M-6 -6L6 6M6 -6L-6 6" />
            <text x={14} y={6}>{l.open.label}</text>
          </g> : <circle r={3.2} cx={l.d.split(' ').slice(-2)[0]} cy={l.d.split(' ').slice(-1)[0]} />}
        </g>
      ))}
    </svg>
  );
}
