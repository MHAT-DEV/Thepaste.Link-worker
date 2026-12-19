import { useId } from 'react';
import type { AnalyticsBucket, AnalyticsTimePoint } from '../../shared/analytics';

const SERIES_CLASSES = [
	'stroke-brand fill-brand',
	'stroke-accent fill-accent',
	'stroke-success fill-success',
	'stroke-warning fill-warning',
	'stroke-danger fill-danger',
] as const;

const DONUT_CLASSES = [
	'stroke-brand',
	'stroke-accent',
	'stroke-success',
	'stroke-warning',
	'stroke-danger',
] as const;

interface LineChartProps {
	points: readonly AnalyticsTimePoint[];
	metric: 'views' | 'uniqueVisitors';
	label: string;
}

/** Dependency-free responsive line chart. Values are also exposed as text. */
export function AnalyticsLineChart({ points, metric, label }: LineChartProps) {
	const titleId = useId();
	const width = 600;
	const height = 200;
	const values = points.map((point) => point[metric]);
	const max = Math.max(1, ...values);
	const step = points.length > 1 ? width / (points.length - 1) : width;
	const coordinates = points.map((point, index) => {
		const x = points.length > 1 ? index * step : width / 2;
		const y = height - (point[metric] / max) * (height - 16) - 8;
		return { x, y, point };
	});
	const polyline = coordinates.map((entry) => `${entry.x.toFixed(1)},${entry.y.toFixed(1)}`).join(' ');

	return (
		<figure className="analytics-chart">
			<svg
				viewBox={`0 0 ${width} ${height}`}
				role="img"
				aria-labelledby={titleId}
				preserveAspectRatio="none"
				className="h-48 w-full overflow-visible"
			>
				<title id={titleId}>{label}</title>
				<line x1="0" y1={height} x2={width} y2={height} className="stroke-line" strokeWidth="1" />
				<polyline
					points={polyline}
					fill="none"
					strokeWidth="2.5"
					strokeLinejoin="round"
					strokeLinecap="round"
					className={SERIES_CLASSES[0]}
					vectorEffect="non-scaling-stroke"
				/>
				{coordinates.map((entry) => (
					<circle
						key={entry.point.day}
						cx={entry.x}
						cy={entry.y}
						r="3"
						className={SERIES_CLASSES[0]}
					>
						<title>{`${entry.point.day}: ${entry.point[metric]}`}</title>
					</circle>
				))}
			</svg>
			<figcaption className="mt-2 flex justify-between font-mono text-[0.7rem] text-muted">
				<span>{points[0]?.day ?? ''}</span>
				<span>{points[points.length - 1]?.day ?? ''}</span>
			</figcaption>
			<ul className="sr-only">
				{points.map((point) => (
					<li key={point.day}>
						{point.day}: {point[metric]}
					</li>
				))}
			</ul>
		</figure>
	);
}

interface BarChartProps {
	buckets: readonly AnalyticsBucket[];
	label: string;
	formatKey?: (key: string) => string;
}

/** Accessible horizontal bars. No external chart dependency. */
export function AnalyticsBarChart({ buckets, label, formatKey }: BarChartProps) {
	const max = Math.max(1, ...buckets.map((bucket) => bucket.views));
	return (
		<figure className="analytics-chart" aria-label={label}>
			<ul className="space-y-2.5">
				{buckets.map((bucket) => (
					<li key={bucket.key} title={`${bucket.key}: ${bucket.views}`}>
						<div className="flex items-baseline justify-between gap-3 text-sm">
							<span className="min-w-0 truncate font-medium text-ink">
								{formatKey ? formatKey(bucket.key) : bucket.key}
							</span>
							<span className="shrink-0 font-mono text-xs tabular-nums text-muted">
								{bucket.views}
							</span>
						</div>
						<div className="mt-1 h-2 overflow-hidden rounded-pill bg-sunken" aria-hidden="true">
							<div
								className="h-full origin-left rounded-pill bg-brand"
								style={{ transform: `scaleX(${bucket.views / max})` }}
							/>
						</div>
					</li>
				))}
			</ul>
		</figure>
	);
}

interface DonutChartProps {
	buckets: readonly AnalyticsBucket[];
	label: string;
	formatKey?: (key: string) => string;
}

export function AnalyticsDonutChart({ buckets, label, formatKey }: DonutChartProps) {
	const total = buckets.reduce((sum, bucket) => sum + bucket.views, 0);
	const radius = 42;
	const circumference = 2 * Math.PI * radius;
	let offset = 0;
	return (
		<figure className="analytics-chart flex flex-wrap items-center gap-5" aria-label={label}>
			<svg viewBox="0 0 120 120" role="img" aria-label={label} className="size-32 shrink-0">
				<circle
					cx="60"
					cy="60"
					r={radius}
					fill="none"
					strokeWidth="14"
					className="stroke-sunken"
				/>
				{buckets.map((bucket, index) => {
					const length = total > 0 ? (bucket.views / total) * circumference : 0;
					const dash = `${length} ${circumference - length}`;
					const element = (
						<circle
							key={bucket.key}
							cx="60"
							cy="60"
							r={radius}
							fill="none"
							strokeWidth="14"
							strokeDasharray={dash}
							strokeDashoffset={-offset}
							transform="rotate(-90 60 60)"
							className={DONUT_CLASSES[index % DONUT_CLASSES.length]}
						>
							<title>{`${bucket.key}: ${bucket.views}`}</title>
						</circle>
					);
					offset += length;
					return element;
				})}
			</svg>
			<ul className="min-w-0 flex-1 space-y-1.5 text-sm">
				{buckets.map((bucket, index) => (
					<li key={bucket.key} className="flex items-center justify-between gap-3">
						<span className="flex min-w-0 items-center gap-2">
							<span
								aria-hidden="true"
								className={`size-2.5 shrink-0 rounded-full ${
									['bg-brand', 'bg-accent', 'bg-success', 'bg-warning', 'bg-danger'][
										index % 5
									]
								}`}
							/>
							<span className="truncate font-medium text-ink">
								{formatKey ? formatKey(bucket.key) : bucket.key}
							</span>
						</span>
						<span className="shrink-0 font-mono text-xs tabular-nums text-muted">
							{bucket.views}
						</span>
					</li>
				))}
			</ul>
		</figure>
	);
}
