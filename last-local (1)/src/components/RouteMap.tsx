import type { RouteDefinition } from '../../shared/gameTypes';

interface RouteMapProps {
  route: RouteDefinition;
  currentStationIndex: number;
  skippedStations: string[];
  trueDestination?: string;
  publicTicketDestination?: string;
  compact?: boolean;
}

export function RouteMap({
  route,
  currentStationIndex,
  skippedStations,
  trueDestination,
  publicTicketDestination,
  compact = false,
}: RouteMapProps) {
  const total = route.stations.length;
  const progressRatio = total > 1 ? currentStationIndex / (total - 1) : 0;

  return (
    <div className="w-full">
      <div className="flex items-center justify-between gap-2 mb-2 text-xs text-[#9AA5B4]">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-mono-tabular text-[#F5B84B] shrink-0">{route.trainNumber}</span>
          <span aria-hidden="true">·</span>
          <span className="truncate text-[#F3F4F6] font-medium">{route.name}</span>
        </div>
        <span className="font-mono-tabular shrink-0">
          Stop {currentStationIndex + 1}/{total}
        </span>
      </div>

      <div className="relative overflow-x-auto rail-scroll pb-2">
        <div className={compact ? 'min-w-[460px] pt-2 pb-1 px-2' : 'min-w-[560px] pt-3 pb-2 px-3'}>
          {/* Track Line */}
          <div className="relative h-1.5 rounded-full bg-[#1C2A3E]">
            <div
              className="absolute inset-y-0 left-0 rounded-full bg-[#F5B84B] transition-all duration-500"
              style={{ width: `${Math.min(100, Math.max(0, progressRatio * 100))}%` }}
            />
            {/* Train marker */}
            <div
              className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-sm bg-[#F5B84B] border border-[#080B12] transition-all duration-500"
              style={{ left: `${Math.min(100, Math.max(0, progressRatio * 100))}%` }}
              title={`Current train location: ${route.stations[currentStationIndex]}`}
            />
          </div>

          {/* Stations */}
          <div className="grid mt-3 gap-1" style={{ gridTemplateColumns: `repeat(${total}, minmax(0, 1fr))` }}>
            {route.stations.map((station, idx) => {
              const isCurrent = idx === currentStationIndex;
              const isPast = idx < currentStationIndex;
              const isSkipped = skippedStations.includes(station);
              const isTrueDest = trueDestination === station;
              const isPublicDest = publicTicketDestination === station;

              return (
                <div key={station} className="flex flex-col items-center text-center px-0.5">
                  <span
                    className={`w-2 h-2 rounded-full mb-1.5 ${
                      isSkipped
                        ? 'bg-[#E04B4B]'
                        : isCurrent
                        ? 'bg-[#F5B84B]'
                        : isPast
                        ? 'bg-[#5FBF89]'
                        : 'bg-[#3A4B63]'
                    }`}
                  />
                  <span
                    className={`leading-tight ${compact ? 'text-[10px]' : 'text-[11px]'} ${
                      isSkipped
                        ? 'line-through text-[#E04B4B]'
                        : isCurrent
                        ? 'text-[#F5B84B] font-semibold'
                        : isPast
                        ? 'text-[#9AA5B4]'
                        : 'text-[#CBD5E1]'
                    }`}
                  >
                    {station}
                  </span>
                  {(isTrueDest || isPublicDest || isSkipped) && (
                    <span
                      className={`mt-0.5 text-[9px] font-mono-tabular ${
                        isSkipped
                          ? 'text-[#E04B4B]'
                          : isTrueDest
                          ? 'text-[#5FBF89]'
                          : 'text-[#F5B84B]'
                      }`}
                    >
                      {isSkipped
                        ? 'Skipped'
                        : isTrueDest && isPublicDest
                        ? 'Target'
                        : isTrueDest
                        ? 'Secret'
                        : 'Ticket'}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
