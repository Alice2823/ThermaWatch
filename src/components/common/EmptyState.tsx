import React from 'react';

interface EmptyStateProps {
  icon?: string | React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}

const EmptyState: React.FC<EmptyStateProps> = ({
  icon = '🔍',
  title,
  description,
  action,
}) => {
  return (
    <div className="flex flex-col items-center justify-center py-16 px-4 gap-4 rounded-xl border border-glass-border bg-glass-bg shadow-glass text-center max-w-lg mx-auto">
      <span className="text-5xl" role="img" aria-label={title}>
        {icon}
      </span>
      <h3 className="text-lg font-medium text-white/80">{title}</h3>
      <p className="text-sm text-white/50 leading-relaxed max-w-sm">
        {description}
      </p>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
};

export default React.memo(EmptyState);
