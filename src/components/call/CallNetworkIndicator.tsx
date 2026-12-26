import type { CallStatsSnapshot } from '../../types/call';
import { cn } from '../../lib/cn';

interface CallNetworkIndicatorProps {
  stats: CallStatsSnapshot;
  showRoute?: boolean;
  className?: string;
}

export function CallNetworkIndicator({
  stats,
  showRoute = true,
  className,
}: CallNetworkIndicatorProps) {
  const filledBars =
    stats.quality === 'excellent'
      ? 4
      : stats.quality === 'good'
        ? 3
        : stats.quality === 'fair'
          ? 2
          : stats.quality === 'poor'
            ? 1
            : 0;

  const barColor =
    stats.quality === 'excellent' || stats.quality === 'good'
      ? 'bg-emerald-400'
      : stats.quality === 'fair'
        ? 'bg-amber-400'
        : stats.quality === 'poor'
          ? 'bg-red-400'
          : 'bg-white/30';

  const routeLabel =
    stats.route === 'relay'
      ? 'Relay'
      : stats.route === 'host' || stats.route === 'srflx' || stats.route === 'prflx'
        ? 'P2P'
        : null;

  const tooltipParts = [`Network: ${stats.quality}`];
  if (stats.rttMs !== null) tooltipParts.push(`RTT ${stats.rttMs} ms`);
  if (stats.packetLossPct !== null) tooltipParts.push(`Loss ${stats.packetLossPct}%`);
  if (stats.bitrateKbps !== null) tooltipParts.push(`${stats.bitrateKbps} kbps`);
  if (routeLabel) tooltipParts.push(`Path: ${routeLabel}`);

  return (
    <span
      title={tooltipParts.join(' · ')}
      aria-label={tooltipParts.join(', ')}
      className={cn(
        'inline-flex items-center gap-1.5 text-[11.5px] font-medium text-white/80 select-none',
        className
      )}
    >
      <span className="inline-flex items-end gap-[2px] h-3" aria-hidden="true">
        {[4, 7, 10, 12].map((height, idx) => (
          <span
            key={height}
            style={{ height: `${height}px` }}
            className={cn(
              'w-[3px] rounded-[1px] transition-colors',
              idx < filledBars ? barColor : 'bg-white/25'
            )}
          />
        ))}
      </span>
      {showRoute && routeLabel && (
        <span className="rounded px-1.5 py-0.5 text-[10.5px] leading-none bg-white/10 text-white/85">
          {routeLabel}
        </span>
      )}
    </span>
  );
}
