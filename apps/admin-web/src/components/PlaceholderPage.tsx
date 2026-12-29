import React from 'react';
import { Layers } from 'lucide-react';
import { Badge, Card, EmptyState } from './ui';

interface PlaceholderPageProps {
  title: string;
  milestone: string;
  description: string;
  plannedCapabilities: string[];
}

export const PlaceholderPage: React.FC<PlaceholderPageProps> = ({
  title,
  milestone,
  description,
  plannedCapabilities,
}) => {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-[#172033] dark:text-slate-100">{title}</h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{description}</p>
        </div>
        <Badge variant="violet">{milestone} Placeholder</Badge>
      </div>

      <Card>
        <EmptyState
          icon={<Layers className="h-6 w-6" />}
          title={`${title} activates in ${milestone}`}
          description="Per Phase 1 architecture rules, no fake statistics or mock moderation records are shown here. Backend schemas and RBAC permissions are prepared for seamless milestone activation."
        />
      </Card>

      <Card title="Planned Module Capabilities" subtitle="Defined in FIC VYONEX Master Architecture">
        <ul className="grid gap-2.5 sm:grid-cols-2">
          {plannedCapabilities.map((item) => (
            <li
              key={item}
              className="flex items-center gap-2.5 rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5 text-sm dark:border-slate-800 dark:bg-slate-900/40"
            >
              <span className="h-2 w-2 rounded-full bg-[#356DF3]" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
};
