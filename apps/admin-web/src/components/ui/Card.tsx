import React from 'react';

export interface CardProps {
  children: React.ReactNode;
  className?: string;
  title?: string;
  subtitle?: string;
  action?: React.ReactNode;
  interactive?: boolean;
}

export const Card: React.FC<CardProps> = ({
  children,
  className = '',
  title,
  subtitle,
  action,
  interactive = false,
}) => {
  return (
    <div
      className={`rounded-2xl border border-[#E5EAF3] bg-white p-5 shadow-[0_2px_10px_rgba(20,33,61,0.04)] transition-all duration-200 dark:border-slate-800 dark:bg-[#111A2E] ${
        interactive ? 'vyonex-card-hover' : ''
      } ${className}`}
    >
      {(title || subtitle || action) && (
        <div className="mb-4 flex items-start justify-between gap-4 border-b border-[#EDF1F8] pb-3.5 dark:border-slate-800/80">
          <div>
            {title && (
              <h3 className="font-heading text-base font-bold text-[#172033] dark:text-slate-100">
                {title}
              </h3>
            )}
            {subtitle && (
              <p className="mt-0.5 text-xs text-[#64748B] dark:text-slate-400">{subtitle}</p>
            )}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </div>
      )}
      {children}
    </div>
  );
};
