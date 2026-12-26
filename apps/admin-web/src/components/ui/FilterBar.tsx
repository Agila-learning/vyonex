import React, { useState } from 'react';
import { RotateCcw, Search, SlidersHorizontal, X } from 'lucide-react';
import { Badge } from './Badge';
import { Button } from './Button';

export interface FilterChipOption {
  label: string;
  value: string;
}

export interface FilterBarProps {
  searchValue: string;
  onSearchChange: (value: string) => void;
  searchPlaceholder?: string;
  quickChips?: FilterChipOption[];
  selectedQuickChip?: string;
  onSelectQuickChip?: (value: string) => void;
  activeFilterCount?: number;
  onClearAll?: () => void;
  onReset?: () => void;
  advancedFilters?: React.ReactNode;
  rightActions?: React.ReactNode;
}

export const FilterBar: React.FC<FilterBarProps> = ({
  searchValue,
  onSearchChange,
  searchPlaceholder = 'Search records...',
  quickChips,
  selectedQuickChip,
  onSelectQuickChip,
  activeFilterCount = 0,
  onClearAll,
  onReset,
  advancedFilters,
  rightActions,
}) => {
  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <div className="space-y-3 rounded-2xl border border-[#E5EAF3] bg-white p-4 shadow-[0_2px_10px_rgba(20,33,61,0.03)] dark:border-slate-800 dark:bg-[#111A2E]">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
          <input
            type="search"
            value={searchValue}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            className="h-10 w-full rounded-xl border border-[#E5EAF3] bg-[#F5F7FC] pl-10 pr-9 text-sm text-[#172033] placeholder:text-[#64748B] transition-colors focus:border-[#356DF3] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#356DF3]/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
          {searchValue.length > 0 && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-[#64748B] hover:bg-slate-200/70 dark:hover:bg-slate-800"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {advancedFilters && (
            <Button
              type="button"
              variant={drawerOpen || activeFilterCount > 0 ? 'secondary' : 'outline'}
              size="sm"
              onClick={() => setDrawerOpen((v) => !v)}
              leftIcon={<SlidersHorizontal className="h-3.5 w-3.5" />}
            >
              Filters
              {activeFilterCount > 0 && (
                <Badge variant="cyan" className="ml-1 px-1.5 py-0 text-[10px]">
                  {activeFilterCount}
                </Badge>
              )}
            </Button>
          )}

          {(activeFilterCount > 0 || searchValue.length > 0) && onClearAll && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onClearAll}
              leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
            >
              Clear All
            </Button>
          )}

          {rightActions}
        </div>
      </div>

      {quickChips && quickChips.length > 0 && onSelectQuickChip && (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          {quickChips.map((chip) => {
            const active = selectedQuickChip === chip.value;
            return (
              <button
                key={chip.value}
                type="button"
                onClick={() => onSelectQuickChip(chip.value)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition-all ${
                  active
                    ? 'bg-[#356DF3] text-white shadow-sm'
                    : 'border border-[#E5EAF3] bg-[#F5F7FC] text-[#64748B] hover:border-[#356DF3]/40 hover:text-[#172033] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      )}

      {drawerOpen && advancedFilters && (
        <div className="rounded-xl border border-[#E5EAF3] bg-[#F5F7FC]/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/50">
          <div className="mb-2.5 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
              Advanced Filters
            </span>
            {onReset && (
              <button
                type="button"
                onClick={onReset}
                className="text-xs font-semibold text-[#356DF3] hover:underline"
              >
                Reset
              </button>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{advancedFilters}</div>
        </div>
      )}
    </div>
  );
};
