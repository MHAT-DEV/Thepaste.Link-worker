import type { ReactNode } from 'react';
import {
	eyebrowClass,
	primaryButtonClass,
	textLinkClass as uiTextLinkClass,
} from '../../lib/ui';

export const primaryActionClass = primaryButtonClass;

export const textLinkClass = uiTextLinkClass;

interface AuthLayoutProps {
	eyebrow: string;
	title: string;
	body: string;
	bullets: readonly string[];
	sheetEyebrow: string;
	children: ReactNode;
}

export function AuthLayout({
	eyebrow,
	title,
	body,
	bullets,
	sheetEyebrow,
	children,
}: AuthLayoutProps) {
	return (
		<section className="relative grid gap-12 pb-20 pt-2 sm:pb-24 lg:grid-cols-12 lg:items-center lg:gap-10 lg:pb-28">
			<div
				aria-hidden="true"
				className="pointer-events-none absolute -top-16 right-0 -z-10 size-[22rem] rounded-full bg-brand/10 blur-3xl"
			/>
			<div className="lg:col-span-6 xl:col-span-5">
				<p className={eyebrowClass}>{eyebrow}</p>
				<h1 className="mt-6 text-balance text-4xl font-semibold leading-[1.04] tracking-[-0.045em] text-ink sm:text-5xl lg:text-[3.3rem]">
					{title}
				</h1>
				<p className="mt-5 max-w-[48ch] text-lg leading-relaxed text-muted">{body}</p>
				<ul className="mt-8 max-w-[48ch] space-y-3.5 border-t border-line pt-6 text-sm leading-relaxed text-ink">
					{bullets.map((item) => (
						<li key={item} className="flex gap-3">
							<span
								aria-hidden="true"
								className="mt-1.5 size-2 shrink-0 rounded-full bg-gradient-to-br from-brand to-accent"
							/>
							<span>{item}</span>
						</li>
					))}
				</ul>
			</div>
			<div className="lg:col-span-6 xl:col-span-7">
				<div className="relative mx-auto w-full max-w-[35rem] lg:ml-auto lg:mr-0">
					<div
						aria-hidden="true"
						className="pointer-events-none absolute -inset-6 -z-10 rounded-[2rem] bg-gradient-to-br from-brand/15 via-transparent to-accent/10 blur-2xl"
					/>
					<div className="tp-sheen glass-strong relative overflow-hidden rounded-panel p-6 pt-8 shadow-[var(--shadow-dialog)] sm:p-8 sm:pt-9">
						<p className="font-mono text-[0.7rem] font-semibold uppercase tracking-[0.16em] text-brand">
							{sheetEyebrow}
						</p>
						{children}
					</div>
				</div>
			</div>
		</section>
	);
}
