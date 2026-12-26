import React from 'react';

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
        const pct = Math.max(4, Math.round((item.value / maxVal) * 100));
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

export const MetricHeroTile: React.FC<{
  label: string;
  value: string | number;
  sublabel?: string;
  icon: React.ReactNode;
  accentBarClass?: string;
  iconBgClass?: string;
}> = ({
  label,
  value,
  sublabel,
  icon,
  accentBarClass = 'from-[#356DF3] to-[#8055E8]',
  iconBgClass = 'bg-[#356DF3]/10 text-[#356DF3]',
}) => {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-[#E5EAF3] bg-white p-5 shadow-[0_2px_10px_rgba(20,33,61,0.04)] transition-all hover:-translate-y-0.5 hover:shadow-md dark:border-slate-800 dark:bg-[#111A2E]">
      <div className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${accentBarClass}`} />
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-[#64748B] dark:text-slate-400">
            {label}
          </p>
          <p className="mt-2 font-heading text-3xl font-bold tracking-tight text-[#172033] dark:text-white">
            {value}
          </p>
          {sublabel && (
            <p className="mt-1 text-xs text-[#64748B] dark:text-slate-400">{sublabel}</p>
          )}
        </div>
        <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${iconBgClass}`}>
          {icon}
        </div>
      </div>
    </div>
  );
};
