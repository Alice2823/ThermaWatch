import React from 'react';
import { LineChart, Line, ResponsiveContainer, YAxis } from 'recharts';

interface DataPoint {
  time: number;
  label?: string;
  [key: string]: any;
}

interface MiniChartProps {
  data: DataPoint[];
  dataKeys: string[];
  colors?: string[];
  height?: number;
  showGrid?: boolean;
  domain?: [number | string, number | string];
}

const MiniChart: React.FC<MiniChartProps> = ({
  data,
  dataKeys,
  colors = ['var(--accent-primary)', '#ff3366', '#00ff88', '#ffaa00'],
  height = 48,
  domain = ['dataMin - 1', 'dataMax + 1'],
}) => {
  if (data.length < 2) {
    return (
      <div className="flex items-center justify-center text-xs text-white/30" style={{ height }}>
        Awaiting more history data...
      </div>
    );
  }

  return (
    <div className="w-full" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 2, bottom: 2, left: 2, right: 2 }}>
          <YAxis domain={domain} hide />
          {dataKeys.map((key, index) => (
            <Line
              key={key}
              type="monotone"
              dataKey={key}
              stroke={colors[index % colors.length]}
              strokeWidth={1.5}
              dot={false}
              isAnimationActive={false}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
};

export default React.memo(MiniChart);
