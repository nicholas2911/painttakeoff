import { rowsOnce, timesText } from '../../../areas';
import type { FloorArea, RollFill } from '../estimate';

const ft = (x: number) => {
  const inches = Math.round(x * 12);
  const f = Math.floor(inches / 12);
  return inches % 12 ? `${f}′ ${inches % 12}″` : `${f}′`;
};

/** One room from above: its strips off the roll, the seams between them and
 *  what's left of the last one. */
export function RollPicture({ roll, rollFt, label }: { roll: RollFill; rollFt: number; label: string }) {
  const W = 230;
  const scale = Math.min(W / roll.lengthFt, 130 / roll.widthFt);
  const w = roll.lengthFt * scale;
  const h = roll.widthFt * scale;
  const left = 34;
  const strips = Array.from({ length: roll.strips }, (_, i) => ({ y: i * rollFt, h: Math.min(rollFt, roll.widthFt - i * rollFt) }));
  return (
    <svg className="roll-picture" width={left + W + 6} height={h + 26} role="img" aria-label={`${label}: ${roll.strips} strips, ${roll.seams} seams`}>
      {strips.map((s, i) => (
        <g key={i}>
          <rect x={left} y={4 + s.y * scale} width={w} height={s.h * scale} className={i % 2 ? 'roll-strip odd' : 'roll-strip'} />
          {s.h * scale > 11 && w > 60 && (
            <text x={left + w / 2} y={4 + (s.y + s.h / 2) * scale + 4} textAnchor="middle">
              {i + 1}: {ft(s.h)} wide{s.h < rollFt - 0.04 ? ', cut' : ''}
            </text>
          )}
          {i > 0 && <line x1={left} x2={left + w} y1={4 + s.y * scale} y2={4 + s.y * scale} className="roll-seam" />}
        </g>
      ))}
      <rect x={left} y={4} width={w} height={h} className="roll-room" />
      <text x={left - 4} y={4 + h / 2 + 4} textAnchor="end">
        {ft(roll.widthFt)}
      </text>
      <text x={left + w / 2} y={h + 20} textAnchor="middle">
        {ft(roll.lengthFt)}
      </text>
    </svg>
  );
}

/** Every carpet and sheet vinyl room, the way its strips are laid. */
export default function RollPictures({ areas, pageLabelOf }: { areas: readonly FloorArea[]; pageLabelOf(n: number): string }) {
  const rolled = rowsOnce(areas.filter((a) => a.roll));
  if (!rolled.length) return null;
  return (
    <>
      <h3 className="prop-h">Strips and seams</h3>
      <div className="roll-pictures" role="list" aria-label="Strips and seams">
        {rolled.map(({ row: a, n }) => (
          <div className="roll-card" role="listitem" key={a.id}>
            <div>
              <strong>{a.label}</strong>
              {timesText(n)} <span className="we-dim">{a.code.code}, {pageLabelOf(a.pageNum)}</span>
            </div>
            <RollPicture roll={a.roll!} rollFt={a.code.rollFt} label={a.label} />
            <div className="we-dim">
              Cut {a.roll!.strips} × {a.roll!.stripFt}′ off the {ft(a.code.rollFt)} roll
              {a.roll!.seams ? `. ${a.roll!.seams} seam${a.roll!.seams === 1 ? '' : 's'}, ${Math.round(a.roll!.seamFt)}′` : '. No seams'}
              {a.odd ? '. Not a plain rectangle: check on site' : ''}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
