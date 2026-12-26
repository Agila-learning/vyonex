import React from 'react';

type BadgeVariant = 'navy' | 'blue' | 'violet' | 'cyan' | 'success' | 'warning' | 'danger' | 'neutral';

export interface BadgeProps {
  variant?: BadgeVariant;
  children: React.ReactNode;
  dot?: boolean;
  className?: string;
}

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  navy: 'bg-[#14213D]/10 text-[#14213D] dark:bg-[#356DF3]/20 dark:text-blue-200',
  blue: 'bg-[#356DF3]/10 text-[#356DF3] dark:bg-[#356DF3]/20 dark:text-blue-300',
  violet: 'bg-[#8055E8]/10 text-[#8055E8] dark:bg-[#8055E8]/20 dark:text-violet-300',
  cyan: 'bg-[#35C9D0]/15 text-[#0E7490] dark:bg-[#35C9D0]/20 dark:text-cyan-300',
  success: 'bg-[#ECFDF3] text-[#16A34A] dark:bg-emerald-950/60 dark:text-emerald-300',
  warning: 'bg-[#FFFBEB] text-[#B45309] dark:bg-amber-950/60 dark:text-amber-300',
  danger: 'bg-[#FEF2F2] text-[#DC2626] dark:bg-red-950/60 dark:text-red-300',
  neutral: 'bg-slate-100 text-[#64748B] dark:bg-slate-800 dark:text-slate-300',
};

const DOT_COLOR: Record<BadgeVariant, string> = {
  navy: 'bg-[#14213D]',
  blue: 'bg-[#356DF3]',
  violet: 'bg-[#8055E8]',
  cyan: 'bg-[#35C9D0]',
  success: 'bg-[#16A34A]',
  warning: 'bg-[#F59E0B]',
  danger: 'bg-[#DC2626]',
  neutral: 'bg-[#64748B]',
};

export const Badge: React.FC<BadgeProps> = ({
  variant = 'neutral',
  children,
  dot = false,
  className = '',
}) => {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${VARIANT_CLASSES[variant]} ${className}`}
    >
      {dot && <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${DOT_COLOR[variant]}`} />}
      {children}
    </span>
  );
};
