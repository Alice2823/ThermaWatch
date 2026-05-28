import React from 'react';

interface LoadingSkeletonProps {
  count?: number;
}

const LoadingSkeleton: React.FC<LoadingSkeletonProps> = ({ count = 8 }) => {
  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 w-full">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="bg-glass-bg border border-glass-border rounded-card p-4 h-36 animate-pulse"
          style={{ animationDelay: `${i * 100}ms` }}
        >
          <div className="h-3 w-20 bg-white/10 rounded mb-4" />
          <div className="h-8 w-16 bg-white/10 rounded mx-auto mb-4" />
          <div className="h-2 w-full bg-white/10 rounded" />
        </div>
      ))}
    </div>
  );
};

export default React.memo(LoadingSkeleton);
