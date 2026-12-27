interface AudioMeterProps {
  level: number;
  active: boolean;
  barClass: string;
  label: string;
}

const BAR_WEIGHTS = [0.35, 0.62, 0.88, 1.0, 0.92, 0.72, 0.54, 0.8, 0.96, 0.68, 0.42];

export function AudioMeter({ level, active, barClass, label }: AudioMeterProps) {
  const safeLevel = active ? Math.max(0.08, Math.min(1, level)) : 0;

  return (
    <div
      className="flex h-6 items-center gap-[3px]"
      aria-label={label}
      role="img"
    >
      {BAR_WEIGHTS.map((weight, index) => {
        const heightPct = active
          ? Math.max(16, Math.round(safeLevel * weight * 100))
          : 14;
        return (
          <span
            key={index}
            style={{ transform: `scaleY(${heightPct / 100})` }}
            className={`h-6 w-[3px] origin-center rounded-full transition-transform duration-100 ease-out ${
              active ? barClass : "bg-slate-200"
            }`}
          />
        );
      })}
    </div>
  );
}
