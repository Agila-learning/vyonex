import React from 'react';

export const Skeleton: React.FC<{ className?: string }> = ({ className = 'h-4 w-full' }) => (
  <div
    aria-hidden="true"
    className={`animate-pulse rounded-lg bg-[#E5EAF3] dark:bg-slate-800 ${className}`}
  />
);

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({ icon, title, description, action }) => (
  <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#E5EAF3] bg-[#F5F7FC]/70 px-6 py-12 text-center dark:border-slate-800 dark:bg-slate-900/30">
    {icon && (
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#356DF3]/10 text-[#356DF3]">
        {icon}
      </div>
    )}
    <h4 className="font-heading text-sm font-bold text-[#172033] dark:text-slate-100">{title}</h4>
    <p className="mt-1 max-w-md text-xs leading-relaxed text-[#64748B] dark:text-slate-400">
      {description}
    </p>
    {action && <div className="mt-4">{action}</div>}
  </div>
);
