import type { DailyStack } from '@/lib/dailyStack';

/** The arrows and dotted circles on the finding. They look like the ones drawn on the other puzzles. */
export default function StackMarks({ stack: { width, height, marks } }: { stack: DailyStack }) {
  const size = Math.max(width, height);
  return (
    <svg
      aria-hidden="true"
      data-testid="stack-marks"
      viewBox={`0 0 ${width} ${height}`}
      className="absolute inset-0 h-full w-full animate-picture pointer-events-none"
    >
      {marks.map((mark, i) =>
        mark.type === 'arrow' ? (
          <path
            key={i}
            transform={`translate(${mark.x * width} ${mark.y * height}) rotate(${mark.rotation}) scale(${size / 600})`}
            d="M0 0-26-14V-5H-70V5H-26V14Z"
            fill="#fff"
            stroke="#000"
            strokeWidth={1.5}
          />
        ) : (
          <ellipse
            key={i}
            cx={mark.x * width}
            cy={mark.y * height}
            rx={(mark.width * width) / 2}
            ry={(mark.height * height) / 2}
            fill="none"
            stroke="#fff"
            strokeWidth={size / 170}
            strokeDasharray={`${size / 60} ${size / 85}`}
          />
        )
      )}
    </svg>
  );
}
