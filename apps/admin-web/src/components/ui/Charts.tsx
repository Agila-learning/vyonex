import React, { useState } from 'react';

export interface BarDatum {
  label: string;
  value: number;
  hint?: string;
  color?: string;
}

export const BarComparisonChart: React.FC<{
  data: BarDatum[];
  emptyText?: string;
}> = ({ data, emptyText = 'No metrics available yet' }) => {
  if (data.length === 0) {
    return <p className="py-6 text-center text-xs text-[#64748B]">{emptyText}</p>;
  }
  const maxVal = Math.max(1, ...data.map((d) => d.value));

  return (
    <div className="space-y-3">
      {data.map((item) => {
        const pct = item.value <= 0 ? 0 : Math.max(4, Math.round((item.value / maxVal) * 100));
        return (
          <div key={item.label} className="group space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#172033] dark:text-slate-200">
                {item.label}
              </span>
              <span className="font-semibold text-[#64748B] dark:text-slate-400">
                {item.value.toLocaleString()}
                {item.hint ? ` · ${item.hint}` : ''}
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#EEF2FA] dark:bg-slate-800">
              <div
                className="h-full rounded-full transition-all duration-300 group-hover:brightness-110"
                style={{
                  width: `${pct}%`,
                  background: item.color ?? 'linear-gradient(90deg, #356DF3 0%, #8055E8 100%)',
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
};

export interface DonutSegment {
  label: string;
  value: number;
  color: string;
}

export const PipelineDonut: React.FC<{
  segments: DonutSegment[];
  centerLabel: string;
  centerValue: string | number;
}> = ({ segments, centerLabel, centerValue }) => {
  const total = segments.reduce((acc, s) => acc + s.value, 0);
  const safeTotal = Math.max(1, total);
  const radius = 38;
  const circumference = 2 * Math.PI * radius;

  let offsetAcc = 0;

  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row">
      <div className="relative flex h-28 w-28 shrink-0 items-center justify-center">
        <svg viewBox="0 0 100 100" className="-rotate-90 h-full w-full">
          <circle
            cx="50"
            cy="50"
            r={radius}
            fill="transparent"
            stroke="#EEF2FA"
            strokeWidth="12"
            className="dark:stroke-slate-800"
          />
          {total > 0 &&
            segments.map((seg) => {
              const frac = seg.value / safeTotal;
              const dash = frac * circumference;
              const dashOffset = -offsetAcc;
              offsetAcc += dash;
              return (
                <circle
                  key={seg.label}
                  cx="50"
                  cy="50"
                  r={radius}
                  fill="transparent"
                  stroke={seg.color}
                  strokeWidth="12"
                  strokeDasharray={`${dash} ${circumference}`}
                  strokeDashoffset={dashOffset}
                  strokeLinecap="butt"
                />
              );
            })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="font-heading text-lg font-bold text-[#172033] dark:text-white">
            {centerValue}
          </span>
          <span className="text-[10px] font-semibold uppercase tracking-wide text-[#64748B]">
            {centerLabel}
          </span>
        </div>
      </div>

      <div className="flex-1 space-y-2 w-full">
        {segments.map((seg) => {
          const pct = total > 0 ? Math.round((seg.value / total) * 100) : 0;
          return (
            <div key={seg.label} className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: seg.color }}
                />
                <span className="font-medium text-[#172033] dark:text-slate-200">{seg.label}</span>
              </div>
              <span className="font-semibold text-[#64748B] dark:text-slate-400">
                {seg.value.toLocaleString()} ({pct}%)
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export interface TrendSeriesConfig {
  key: string;
  label: string;
  color: string;
  values: number[];
}

export const TrendLineChart: React.FC<{
  labels: string[];
  series: TrendSeriesConfig[];
  formatValue?: (val: number) => string;
  emptyText?: string;
  height?: number;
}> = ({
  labels,
  series,
  formatValue = (v) => v.toLocaleString(),
  emptyText = 'No activity recorded during the selected date range.',
  height = 200,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const pointCount = labels.length;
  const allValues = series.flatMap((s) => s.values);
  const maxVal = allValues.length > 0 ? Math.max(...allValues) : 0;

  if (pointCount === 0 || maxVal <= 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#DCE4F2] bg-[#F8FAFF] px-4 py-10 text-center dark:border-slate-800 dark:bg-slate-900/40">
        <p className="text-xs font-medium text-[#64748B] dark:text-slate-400">{emptyText}</p>
      </div>
    );
  }

  const svgWidth = 640;
  const svgHeight = height;
  const padLeft = 44;
  const padRight = 16;
  const padTop = 16;
  const padBottom = 26;
  const plotW = svgWidth - padLeft - padRight;
  const plotH = svgHeight - padTop - padBottom;
  const niceMax = Math.max(1, maxVal);

  const getX = (idx: number) =>
    pointCount === 1 ? padLeft + plotW / 2 : padLeft + (idx / (pointCount - 1)) * plotW;
  const getY = (val: number) => padTop + plotH - (Math.max(0, val) / niceMax) * plotH;

  const activeIdx = hoverIdx !== null && hoverIdx < pointCount ? hoverIdx : pointCount - 1;
  const xTickStep = Math.max(1, Math.ceil(pointCount / 6));

  return (
    <div className="space-y-3">
      {/* Legend + Active Point Readout */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          {series.map((s) => (
            <div key={s.key} className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: s.color }} />
              <span className="font-semibold text-[#172033] dark:text-slate-200">{s.label}</span>
            </div>
          ))}
        </div>
        <div className="rounded-lg bg-[#F5F7FC] px-2.5 py-1 text-[11px] font-semibold text-[#14213D] dark:bg-slate-800 dark:text-slate-200">
          {labels[activeIdx]}:{' '}
          {series.map((s, idx) => `${idx > 0 ? ' · ' : ''}${s.label}: ${formatValue(s.values[activeIdx] ?? 0)}`)}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${svgWidth} ${svgHeight}`}
        className="w-full overflow-visible select-none"
        role="img"
        aria-label={`Trend chart covering ${labels.length} intervals`}
      >
        {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
          const y = padTop + plotH - frac * plotH;
          const tickVal = Math.round(niceMax * frac);
          return (
            <g key={frac}>
              <line
                x1={padLeft}
                y1={y}
                x2={svgWidth - padRight}
                y2={y}
                stroke="#E5EAF3"
                strokeDasharray="4 4"
                strokeWidth="1"
              />
              <text
                x={padLeft - 6}
                y={y + 3}
                textAnchor="end"
                fontSize="10"
                fill="#64748B"
              >
                {formatValue(tickVal)}
              </text>
            </g>
          );
        })}

        {/* Vertical guide at active bucket */}
        <line
          x1={getX(activeIdx)}
          y1={padTop}
          x2={getX(activeIdx)}
          y2={padTop + plotH}
          stroke="#CBD5E1"
          strokeWidth="1"
          strokeDasharray="3 3"
        />

        {series.map((s) => {
          const pts = s.values.map((v, i) => `${getX(i)},${getY(v)}`).join(' ');
          const areaPts = `${padLeft},${padTop + plotH} ${pts} ${getX(pointCount - 1)},${padTop + plotH}`;
          return (
            <g key={s.key}>
              {series.length === 1 && (
                <polygon points={areaPts} fill={s.color} fillOpacity="0.1" />
              )}
              <polyline
                fill="none"
                stroke={s.color}
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={pts}
              />
              {s.values.map((v, i) => (
                <circle
                  key={`${s.key}-${i}`}
                  cx={getX(i)}
                  cy={getY(v)}
                  r={i === activeIdx ? 4.5 : 2.5}
                  fill={i === activeIdx ? '#FFFFFF' : s.color}
                  stroke={s.color}
                  strokeWidth={i === activeIdx ? 2.5 : 1}
                />
              ))}
            </g>
          );
        })}

        {/* X Axis labels + invisible hover columns */}
        {labels.map((lbl, i) => {
          const x = getX(i);
          const colW = Math.max(12, plotW / Math.max(1, pointCount));
          const showLabel = i === 0 || i === pointCount - 1 || i % xTickStep === 0;
          return (
            <g key={`x-${i}`}>
              {showLabel && (
                <text
                  x={x}
                  y={svgHeight - 6}
                  textAnchor="middle"
                  fontSize="10"
                  fill="#64748B"
                >
                  {lbl}
                </text>
              )}
              <rect
                x={x - colW / 2}
                y={padTop}
                width={colW}
                height={plotH + 10}
                fill="transparent"
                className="cursor-pointer"
                onMouseEnter={() => setHoverIdx(i)}
                onClick={() => setHoverIdx(i)}
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
};

export const GroupedBarChart: React.FC<{
  labels: string[];
  series: TrendSeriesConfig[];
  formatValue?: (val: number) => string;
  emptyText?: string;
}> = ({
  labels,
  series,
  formatValue = (v) => v.toLocaleString(),
  emptyText = 'No activity recorded during the selected date range.',
}) => {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const maxVal = series.flatMap((s) => s.values).reduce((m, v) => Math.max(m, v), 0);

  if (labels.length === 0 || maxVal <= 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#DCE4F2] bg-[#F8FAFF] px-4 py-10 text-center dark:border-slate-800 dark:bg-slate-900/40">
        <p className="text-xs font-medium text-[#64748B] dark:text-slate-400">{emptyText}</p>
      </div>
    );
  }

  // Downsample visually if > 16 buckets so columns stay legible
  const step = labels.length > 16 ? Math.ceil(labels.length / 12) : 1;
  const indices: number[] = [];
  for (let i = 0; i < labels.length; i += step) {
    indices.push(i);
  }
  const activeIdx = selectedIdx !== null && selectedIdx < labels.length ? selectedIdx : labels.length - 1;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          {series.map((s) => (
            <div key={s.key} className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: s.color }} />
              <span className="font-semibold text-[#172033] dark:text-slate-200">{s.label}</span>
            </div>
          ))}
        </div>
        <div className="rounded-lg bg-[#F5F7FC] px-2.5 py-1 text-[11px] font-semibold text-[#14213D] dark:bg-slate-800 dark:text-slate-200">
          {labels[activeIdx]}:{' '}
          {series.map((s, idx) => `${idx > 0 ? ' · ' : ''}${s.label}: ${formatValue(s.values[activeIdx] ?? 0)}`)}
        </div>
      </div>

      <div className="flex h-40 items-end gap-1.5 border-b border-[#E5EAF3] pt-4 dark:border-slate-800">
        {indices.map((i) => (
          <button
            key={i}
            type="button"
            onMouseEnter={() => setSelectedIdx(i)}
            onClick={() => setSelectedIdx(i)}
            className={`group flex h-full flex-1 flex-col items-center justify-end gap-1 rounded-t-lg px-0.5 transition-colors ${
              i === activeIdx ? 'bg-[#EEF4FF]/70 dark:bg-slate-800/70' : 'hover:bg-[#F5F7FC]'
            }`}
          >
            <div className="flex h-full w-full items-end justify-center gap-0.5">
              {series.map((s) => {
                const val = s.values[i] ?? 0;
                const pct = val <= 0 ? 3 : Math.max(8, Math.round((val / maxVal) * 100));
                return (
                  <div
                    key={s.key}
                    className="w-full max-w-[14px] rounded-t-md transition-all"
                    style={{
                      height: `${pct}%`,
                      backgroundColor: val <= 0 ? '#E5EAF3' : s.color,
                    }}
                  />
                );
              })}
            </div>
          </button>
        ))}
      </div>
      <div className="flex items-center justify-between text-[10px] font-medium text-[#64748B]">
        <span>{labels[indices[0]]}</span>
        <span>{labels[indices[Math.floor(indices.length / 2)]]}</span>
        <span>{labels[indices[indices.length - 1]]}</span>
      </div>
    </div>
  );
};

export const MetricHeroTile: React.FC<{
  label: string;
  value: string | number;
  sublabel?: string;
  deltaLabel?: string;
  deltaTone?: 'success' | 'warning' | 'danger' | 'neutral';
  icon: React.ReactNode;
  accentBarClass?: string;
  iconBgClass?: string;
}> = ({
  label,
  value,
  sublabel,
  deltaLabel,
  deltaTone = 'neutral',
  icon,
  accentBarClass = 'from-[#356DF3] to-[#8055E8]',
  iconBgClass = 'bg-[#356DF3]/10 text-[#356DF3]',
}) => {
  const deltaClasses: Record<'success' | 'warning' | 'danger' | 'neutral', string> = {
    success: 'bg-[#ECFDF3] text-[#15803D] dark:bg-emerald-950/60 dark:text-emerald-300',
    warning: 'bg-[#FFFBEB] text-[#B45309] dark:bg-amber-950/60 dark:text-amber-300',
    danger: 'bg-[#FEF2F2] text-[#DC2626] dark:bg-red-950/60 dark:text-red-300',
    neutral: 'bg-[#EEF2FA] text-[#475569] dark:bg-slate-800 dark:text-slate-300',
  };

  return (
    <div className="relative overflow-hidden rounded-2xl border border-[#E5EAF3] bg-white p-5 shadow-[0_2px_10px_rgba(20,33,61,0.04)] transition-all hover:-translate-y-0.5 hover:shadow-md dark:border-slate-800 dark:bg-[#111A2E]">
      <div className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${accentBarClass}`} />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#64748B] dark:text-slate-400">
            {label}
          </p>
          <p className="mt-2 font-heading text-3xl font-bold tracking-tight text-[#172033] dark:text-white">
            {value}
          </p>
          {deltaLabel && (
            <span
              className={`mt-1.5 inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${deltaClasses[deltaTone]}`}
            >
              {deltaLabel}
            </span>
          )}
          {sublabel && (
            <p className="mt-1.5 text-xs text-[#64748B] dark:text-slate-400">{sublabel}</p>
          )}
        </div>
        <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${iconBgClass}`}>
          {icon}
        </div>
      </div>
    </div>
  );
};
