import React from 'react';

type BadgeVariant = 'navy' | 'blue' | 'violet' | 'cyan' | 'success' | 'warning' | 'danger' | 'neutral';

export interface BadgeProps {
  variant?: BadgeVariant;
  children: React.ReactNode;
  className?: string;
}

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  navy: 'bg-[#14213D]/10 text-[#14213D] dark:bg-[#356DF3]/20 dark:text-blue-200',
  blue: 'bg-[#356DF3]/10 text-[#356DF3] dark:bg-[#356DF3]/20 dark:text-blue-300',
  violet: 'bg-[#8055E8]/10 text-[#8055E8] dark:bg-[#8055E8]/20 dark:text-violet-300',
  cyan: 'bg-[#35C9D0]/15 text-[#0E7490] dark:bg-[#35C9D0]/20 dark:text-cyan-300',
  success: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
  warning: 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
  danger: 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300',
  neutral: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

export const Badge: React.FC<BadgeProps> = ({
  variant = 'neutral',
  children,
  className = '',
}) => {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${VARIANT_CLASSES[variant]} ${className}`}
    >
      {children}
    </span>
  );
};
