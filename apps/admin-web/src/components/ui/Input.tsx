import React, { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  helperText?: string;
  leftIcon?: React.ReactNode;
  showPasswordToggle?: boolean;
}

export const Input: React.FC<InputProps> = ({
  label,
  error,
  helperText,
  leftIcon,
  showPasswordToggle = false,
  type = 'text',
  id,
  className = '',
  disabled,
  ...props
}) => {
  const inputId = id ?? props.name ?? label?.toLowerCase().replace(/\s+/g, '-');
  const [revealPassword, setRevealPassword] = useState(false);
  const resolvedType =
    showPasswordToggle && type === 'password' ? (revealPassword ? 'text' : 'password') : type;

  return (
    <div className="space-y-1.5">
      {label && (
        <label
          htmlFor={inputId}
          className="block text-[13px] font-semibold text-[#172033] dark:text-slate-200"
        >
          {label}
        </label>
      )}
      <div className="relative flex items-center">
        {leftIcon && (
          <span className="pointer-events-none absolute left-3.5 text-[#64748B] dark:text-slate-400">
            {leftIcon}
          </span>
        )}
        <input
          id={inputId}
          type={resolvedType}
          disabled={disabled}
          aria-invalid={Boolean(error)}
          className={`h-11 w-full rounded-xl border bg-white text-sm text-[#172033] placeholder:text-[#64748B]/70 transition-all focus:border-[#356DF3] focus:outline-none focus:ring-2 focus:ring-[#356DF3]/20 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 ${
            leftIcon ? 'pl-10' : 'px-3.5'
          } ${showPasswordToggle && type === 'password' ? 'pr-11' : 'pr-3.5'} ${
            error
              ? 'border-[#DC2626] focus:border-[#DC2626] focus:ring-[#DC2626]/20'
              : 'border-[#E5EAF3] dark:border-slate-700'
          } ${className}`}
          {...props}
        />
        {showPasswordToggle && type === 'password' && (
          <button
            type="button"
            onClick={() => setRevealPassword((v) => !v)}
            aria-label={revealPassword ? 'Hide password' : 'Show password'}
            className="absolute right-2.5 rounded-lg p-1.5 text-[#64748B] transition-colors hover:bg-[#F5F7FC] hover:text-[#172033] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#356DF3]"
          >
            {revealPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-xs font-medium text-[#DC2626] dark:text-red-400">
          {error}
        </p>
      )}
      {!error && helperText && (
        <p className="text-xs text-[#64748B] dark:text-slate-400">{helperText}</p>
      )}
    </div>
  );
};
