import { Suspense, useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import { ClipboardPaste, Contact, FileQuestion, Link2, type LucideIcon } from 'lucide-react';
import { PlatformStats } from '../components/PlatformStats';
import { PasteComposer } from '../components/pastes/PasteComposer';
import { ShortenForm } from '../components/links/ShortenForm';
import { RouteFallback } from '../components/ui/RouteFallback';
import { TabList, type TabItem } from '../components/ui/Tabs';
import { lazyNamed } from '../lib/lazyNamed';
import { buttonClass, eyebrowClass } from '../lib/ui';
import { useAuth } from '../lib/auth';
import {
	advanceCreationKey,
	readWorkspaceTabPreference,
	workspaceTabFromHash,
	writeWorkspaceTabPreference,
	type CreationFormKeys,
	type CreationMode,
	type WorkspaceTab,
} from '../lib/creation';

// The bio workspace is the heaviest creator on this page; load it only after
// the visitor opens the Bio tab.
const BioEditor = lazyNamed(() => import('../components/bio/BioEditor'), 'BioEditor');

const TOOL_TABS: ReadonlyArray<{
	id: WorkspaceTab;
	icon: LucideIcon;
	labelKey: string;
}> = [
	{ id: 'links', icon: Link2, labelKey: 'workspace.tabs.links' },
	{ id: 'pastes', icon: ClipboardPaste, labelKey: 'workspace.tabs.pastes' },
	{ id: 'bio', icon: Contact, labelKey: 'workspace.tabs.bio' },
];

export function HomePage() {
	const { t } = useTranslation();
	const { status } = useAuth();
	const location = useLocation();
	const accountType = status === 'authenticated' ? 'member' : 'guest';
	const initialTab =
		workspaceTabFromHash(location.hash) ?? readWorkspaceTabPreference() ?? 'links';
	const [activeTool, setActiveTool] = useState<WorkspaceTab>(initialTab);
	const [visitedTabs, setVisitedTabs] = useState<ReadonlySet<WorkspaceTab>>(
		() => new Set<WorkspaceTab>([initialTab]),
	);
	const [creationKeys, setCreationKeys] = useState<CreationFormKeys>({
		links: 0,
		pastes: 0,
	});
	const tabsId = useId();

	const selectTool = (id: WorkspaceTab) => {
		setActiveTool(id);
		writeWorkspaceTabPreference(id);
		setVisitedTabs((current) => {
			if (current.has(id)) return current;
			const next = new Set(current);
			next.add(id);
			return next;
		});
	};

	const switchCreation = (target: CreationMode) => {
		setCreationKeys((current) => advanceCreationKey(current, target));
		selectTool(target);
	};

	useEffect(() => {
		const fromHash = workspaceTabFromHash(location.hash);
		if (fromHash) selectTool(fromHash);
		// Only react to hash navigation; tab clicks do not change the hash.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [location.hash]);

	const tabItems: TabItem[] = TOOL_TABS.map((tab) => ({
		id: tab.id,
		icon: tab.icon,
		label: t(tab.labelKey),
	}));

	return (
		<div className="space-y-10 pb-16">
			<section id="tools" aria-labelledby="workspace-title" className="scroll-mt-24">
				<div className="tp-sheen relative overflow-hidden rounded-panel border border-line bg-surface/55 shadow-[var(--shadow-sheet)]">
					<div
						aria-hidden="true"
						className="pointer-events-none absolute -right-24 -top-36 size-[22rem] rounded-full bg-brand/20 blur-3xl motion-safe:animate-[tp-glow-pulse_12s_ease-in-out_infinite]"
					/>
					<div
						aria-hidden="true"
						className="pointer-events-none absolute -bottom-28 -left-24 size-[18rem] rounded-full bg-accent/10 blur-3xl"
					/>

					<div className="relative flex flex-col gap-6 px-5 pb-6 pt-8 sm:px-8 sm:pt-10 lg:flex-row lg:items-end lg:justify-between">
						<div className="max-w-[52rem]">
							<p className={eyebrowClass}>{t('workspace.eyebrow')}</p>
							<h1
								id="workspace-title"
								className="mt-4 text-balance text-3xl font-semibold leading-[1.06] tracking-[-0.04em] text-ink sm:text-4xl lg:text-[2.9rem]"
							>
								{t('workspace.title')}
							</h1>
							<p className="mt-4 max-w-[62ch] text-base leading-relaxed text-muted">
								{t('workspace.body')}
							</p>
						</div>
						<nav
							aria-label={t('workspace.helpLinksLabel')}
							className="flex flex-wrap items-center gap-2"
						>
							<Link to="/docs" className={buttonClass('secondary', 'sm')}>
								<FileQuestion className="size-4" aria-hidden="true" />
								{t('navigation.docs')}
							</Link>
							<Link to="/feedback" className={buttonClass('secondary', 'sm')}>
								{t('feedback.actions.newFeedback')}
							</Link>
						</nav>
					</div>

					<div className="relative px-5 pb-6 sm:px-8 sm:pb-8" id="workspace">
						<TabList
							items={tabItems}
							activeId={activeTool}
							onSelect={(id) => selectTool(id as WorkspaceTab)}
							idPrefix={tabsId}
							label={t('workspace.tabsLabel')}
						/>

						<div className="mt-5">
							{TOOL_TABS.map((tab) => {
								if (!visitedTabs.has(tab.id)) return null;
								return (
									<div
										key={tab.id}
										id={`${tabsId}-panel-${tab.id}`}
										role="tabpanel"
										aria-labelledby={`${tabsId}-tab-${tab.id}`}
										hidden={activeTool !== tab.id}
										tabIndex={0}
										className="tp-tab-panel rounded-panel focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus"
									>
										{tab.id === 'links' ? (
											<ShortenForm key={`links-${creationKeys.links}`} onSwitchCreation={switchCreation} />
										) : null}
										{tab.id === 'pastes' ? (
											<PasteComposer
												key={`pastes-${creationKeys.pastes}`}
												accountType={accountType}
												onSwitchCreation={switchCreation}
											/>
										) : null}
										{tab.id === 'bio' ? (
											// Reserve a form-sized area while the heavy editor chunk loads so the
											// lazy panel cannot push the stats section into the viewport and
											// register a layout shift on first paint.
											<Suspense fallback={<RouteFallback className="min-h-[20rem] py-6" />}>
												<BioEditor key={`bio-workspace`} />
											</Suspense>
										) : null}
									</div>
								);
							})}
						</div>
					</div>
				</div>
			</section>

			<PlatformStats />
		</div>
	);
}
