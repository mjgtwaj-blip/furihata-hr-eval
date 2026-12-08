// サーバーで描く簡単なグラフ(SVG)。1系列のみ。各点にマウスを載せると値が出る(title)。表でも同じ値を見せること。
type Datum = { label: string; value: number | null; note?: string };

const W = 640;
const H = 220;
const PAD = { l: 40, r: 12, t: 16, b: 36 };
const SERIES = "#257de0";

function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

function Grid({ max, ticks = 4 }: { max: number; ticks?: number }) {
  ticks = Math.max(1, ticks);
  const ih = H - PAD.t - PAD.b;
  return (
    <g>
      {Array.from({ length: ticks + 1 }, (_, i) => {
        const v = (max / ticks) * i;
        const y = PAD.t + ih - (v / max) * ih;
        return (
          <g key={i}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y} y2={y} stroke="#e3e6ea" strokeWidth={1} />
            <text x={PAD.l - 6} y={y + 4} fontSize={11} textAnchor="end" fill="#666">{Math.round(v * 10) / 10}</text>
          </g>
        );
      })}
    </g>
  );
}

// 上の角だけ4px丸めた棒(下は基線にそろえる)
function roundedTop(x: number, y: number, w: number, h: number) {
  const r = Math.min(4, h, w / 2);
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`;
}

/** 縦棒(件数など)。 */
export function BarChart({ data, title, unit = "", integer = false }: { data: Datum[]; title: string; unit?: string; integer?: boolean }) {
  const top = Math.max(0, ...data.map((d) => d.value ?? 0));
  const max = integer ? Math.max(1, top <= 4 ? top : niceMax(top)) : niceMax(top);
  const ticks = integer && max <= 4 ? max : 4;
  const iw = W - PAD.l - PAD.r;
  const ih = H - PAD.t - PAD.b;
  const slot = iw / Math.max(1, data.length);
  const bw = Math.min(40, slot * 0.6);
  return (
    <figure className="chart">
      <figcaption>{title}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title} style={{ width: "100%", height: "auto" }}>
        <Grid max={max} ticks={ticks} />
        {data.map((d, i) => {
          const v = d.value ?? 0;
          const h = (v / max) * ih;
          const x = PAD.l + slot * i + (slot - bw) / 2;
          const y = PAD.t + ih - h;
          return (
            <g key={d.label}>
              <rect x={PAD.l + slot * i} y={PAD.t} width={slot} height={ih} fill="transparent">
                <title>{`${d.label}: ${v}${unit}`}</title>
              </rect>
              {h > 0 && (
                <path
                  d={roundedTop(x, y, bw, h)}
                  fill={SERIES}
                  pointerEvents="none"
                />
              )}
              {v > 0 && <text x={x + bw / 2} y={y - 4} fontSize={11} textAnchor="middle" fill="#191919">{v}</text>}
              <text x={x + bw / 2} y={H - PAD.b + 16} fontSize={11} textAnchor="middle" fill="#666">{d.label}</text>
            </g>
          );
        })}
        <line x1={PAD.l} x2={W - PAD.r} y1={PAD.t + ih} y2={PAD.t + ih} stroke="#999" strokeWidth={1} />
      </svg>
    </figure>
  );
}

/** 折れ線(推移)。値が無い期は線を切る。 */
export function LineChart({ data, title, max: fixedMax, unit = "" }: { data: Datum[]; title: string; max?: number; unit?: string }) {
  const max = fixedMax ?? niceMax(Math.max(0, ...data.map((d) => d.value ?? 0)));
  const iw = W - PAD.l - PAD.r;
  const ih = H - PAD.t - PAD.b;
  const inset = 56; // 端の期の名前が切れないように内側に寄せる
  const step = data.length > 1 ? (iw - inset * 2) / (data.length - 1) : 0;
  const xy = (i: number, v: number) => [PAD.l + (data.length > 1 ? inset + step * i : iw / 2), PAD.t + ih - (v / max) * ih] as const;
  const segments: string[] = [];
  let cur = "";
  data.forEach((d, i) => {
    if (d.value == null) {
      if (cur) segments.push(cur);
      cur = "";
      return;
    }
    const [x, y] = xy(i, d.value);
    cur += `${cur ? "L" : "M"}${x},${y} `;
  });
  if (cur) segments.push(cur);
  const last = [...data.keys()].reverse().find((i) => data[i].value != null);
  return (
    <figure className="chart">
      <figcaption>{title}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title} style={{ width: "100%", height: "auto" }}>
        <Grid max={max} />
        {segments.map((d, i) => <path key={i} d={d} fill="none" stroke={SERIES} strokeWidth={2} strokeLinejoin="round" />)}
        {data.map((d, i) => {
          const [x, y] = xy(i, d.value ?? 0);
          return (
            <g key={d.label}>
              {d.value != null && <circle cx={x} cy={y} r={4} fill={SERIES} stroke="#fff" strokeWidth={2} />}
              <circle cx={x} cy={y} r={14} fill="transparent">
                <title>{`${d.label}: ${d.value ?? "なし"}${d.value != null ? unit : ""}${d.note ? `(${d.note})` : ""}`}</title>
              </circle>
              {i === last && d.value != null && <text x={x} y={y - 10} fontSize={11} textAnchor="middle" fill="#191919">{d.value}{unit}</text>}
              <text x={x} y={H - PAD.b + 16} fontSize={11} textAnchor="middle" fill="#666">{d.label}</text>
            </g>
          );
        })}
        <line x1={PAD.l} x2={W - PAD.r} y1={PAD.t + ih} y2={PAD.t + ih} stroke="#999" strokeWidth={1} />
      </svg>
    </figure>
  );
}
