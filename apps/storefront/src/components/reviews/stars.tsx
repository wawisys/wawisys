import { formatRating } from "@wawisys/db/reviews";
import { cx } from "@/lib/cx";

const STAR = "M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.5L12 17.3l-5.9 3.2 1.3-6.5L2.5 9.4l6.6-.8z";

function Row({ className }: { className: string }) {
  return (
    <>
      {[0, 1, 2, 3, 4].map((i) => (
        <svg key={i} viewBox="0 0 24 24" aria-hidden className={cx("shrink-0", className)}>
          <path d={STAR} fill="currentColor" />
        </svg>
      ))}
    </>
  );
}

/** Sterne mit anteiliger Füllung (4,4 → vier volle, ein fast halber), für Bildschirmleser als Text */
export function Stars({
  value,
  size = "size-4",
  className,
}: {
  value: number;
  size?: string;
  className?: string;
}) {
  const percent = Math.max(0, Math.min(100, (value / 5) * 100));
  return (
    <span
      role="img"
      aria-label={`${formatRating(value)} von 5 Sternen`}
      className={cx("relative inline-flex align-middle", className)}
    >
      <span className="flex text-border">
        <Row className={size} />
      </span>
      <span
        className="absolute inset-y-0 left-0 flex overflow-hidden text-brand"
        style={{ width: `${percent}%` }}
      >
        <Row className={size} />
      </span>
    </span>
  );
}
