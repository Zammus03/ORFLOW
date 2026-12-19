import { useState } from "react";

// Una sola serie: un solo color (primer color de la paleta validada), sin leyenda.
const BAR = "#257de0";

/** Columnas verticales con tooltip al pasar el mouse y vista de tabla. */
export function ColumnChart({
  data,
  label,
  valueLabel,
  height = 180,
}: {
  data: { key: string; label: string; n: number }[];
  label: string;
  valueLabel: string;
  height?: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const max = Math.max(1, ...data.map((d) => d.n));
  const ticks = niceTicks(max);
  const top = ticks[ticks.length - 1];
  const w = Math.max(320, data.length * 22);
  const padL = 28;
  const padB = 22;
  const plotH = height - padB - 8;
  const band = (w - padL) / data.length;
  const barW = Math.min(24, band * 0.7);
  const y = (n: number) => 8 + plotH - (n / top) * plotH;
  const labelEvery = Math.ceil(data.length / 10);

  return (
    <figure className="chart">
      <figcaption className="toolbar">
        <strong>{label}</strong>
        <button className="link" onClick={() => setTable(!table)}>{table ? "Ver gráfica" : "Ver tabla"}</button>
      </figcaption>
      {table ? (
        <table>
          <thead><tr><th>{label}</th><th>{valueLabel}</th></tr></thead>
          <tbody>{data.map((d) => <tr key={d.key}><td>{d.label}</td><td>{d.n}</td></tr>)}</tbody>
        </table>
      ) : (
        <div className="chart-scroll">
          <svg width={w} height={height} role="img" aria-label={label}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={padL} x2={w} y1={y(t)} y2={y(t)} stroke="#e6eaef" />
                <text x={padL - 6} y={y(t) + 4} textAnchor="end" className="axis">{t}</text>
              </g>
            ))}
            {data.map((d, i) => {
              const x = padL + i * band + (band - barW) / 2;
              const h = Math.max(0, 8 + plotH - y(d.n));
              return (
                <g key={d.key} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
                  <rect x={padL + i * band} y={8} width={band} height={plotH} fill="transparent" />
                  {d.n > 0 && <path d={roundedTop(x, y(d.n), barW, h, Math.min(4, h))} fill={BAR} opacity={hover === null || hover === i ? 1 : 0.55} />}
                  {i % labelEvery === 0 && (
                    <text x={x + barW / 2} y={height - 6} textAnchor="middle" className="axis">{d.label}</text>
                  )}
                </g>
              );
            })}
          </svg>
          {hover !== null && (
            <div className="tooltip" style={{ left: padL + hover * band + band / 2 }}>
              <strong>{data[hover].n}</strong> {valueLabel}
              <br />
              <span>{data[hover].label}</span>
            </div>
          )}
        </div>
      )}
    </figure>
  );
}

/** Barras horizontales (por médico) con el valor al final de cada barra. */
export function BarList({ data, label, valueLabel }: { data: { label: string; n: number }[]; label: string; valueLabel: string }) {
  const max = Math.max(1, ...data.map((d) => d.n));
  return (
    <figure className="chart">
      <figcaption><strong>{label}</strong></figcaption>
      {data.length === 0 && <p className="muted">Sin datos en este periodo.</p>}
      <ul className="barlist">
        {data.map((d) => (
          <li key={d.label} title={`${d.label}: ${d.n} ${valueLabel}`}>
            <span className="bl-label">{d.label}</span>
            <span className="bl-track">
              <span className="bl-bar" style={{ width: `${(d.n / max) * 100}%`, background: BAR }} />
            </span>
            <span className="bl-value">{d.n}</span>
          </li>
        ))}
      </ul>
    </figure>
  );
}

function roundedTop(x: number, y: number, w: number, h: number, r: number) {
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`;
}

function niceTicks(max: number) {
  const step = max <= 5 ? 1 : max <= 10 ? 2 : max <= 25 ? 5 : max <= 50 ? 10 : Math.ceil(max / 5 / 10) * 10;
  const out = [];
  for (let t = 0; t <= max + step - 1; t += step) out.push(t);
  if (out[out.length - 1] < max) out.push(out[out.length - 1] + step);
  return out;
}
