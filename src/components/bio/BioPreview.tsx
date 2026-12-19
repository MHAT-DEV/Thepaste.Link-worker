import {
	ArrowUpRight,
	AtSign,
	BookOpen,
	Calendar,
	Camera,
	ChevronDown,
	ChevronUp,
	Code,
	Globe,
	Heart,
	Link2,
	Mail,
	Music,
	Play,
	ShoppingBag,
	Star,
	Video,
	type LucideIcon,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { bioPaletteClasses, safeBioHost } from '../../lib/bio';
import {
	BIO_LINKS_VISIBLE_BEFORE_MORE,
	normalizePublicBioDestination,
	type BioLinkIconId,
	type PublicBioPageData,
} from '../../shared/bio';

const ICON_COMPONENTS: Record<BioLinkIconId, LucideIcon> = {
	link: Link2,
	globe: Globe,
	mail: Mail,
	instagram: Camera,
	youtube: Play,
	x: AtSign,
	github: Code,
	music: Music,
	video: Video,
	shop: ShoppingBag,
	calendar: Calendar,
	heart: Heart,
	star: Star,
	book: BookOpen,
};

export function BioIcon({
	icon,
	className,
}: {
	icon: BioLinkIconId;
	className?: string;
}) {
	const Icon = ICON_COMPONENTS[icon] ?? Link2;
	return <Icon className={className} strokeWidth={1.9} aria-hidden="true" />;
}

function initialFor(value: string): string {
	const first = Array.from(value.trim())[0];
	return first ? first.toUpperCase() : '•';
}

interface BioPreviewProps {
	page: PublicBioPageData;
}

/**
 * Presentational profile card shared by the public `/u/:username` page and
 * the dashboard live preview. It only renders plain text, validated http(s)
 * destinations, and same-origin avatar references — never user HTML.
 */
export function BioPreview({ page }: BioPreviewProps) {
	const { t } = useTranslation();
	const [avatarFailed, setAvatarFailed] = useState(false);
	const [showAllLinks, setShowAllLinks] = useState(false);

	useEffect(() => {
		setAvatarFailed(false);
	}, [page.avatarUrl]);

	useEffect(() => {
		setShowAllLinks(false);
	}, [page.username]);

	const displayTitle = page.title.trim().length > 0 ? page.title : `@${page.username}`;
	const showAvatar = page.avatarUrl !== null && !avatarFailed;
	const links = page.links.flatMap((link) => {
		const destination = normalizePublicBioDestination(link.destinationUrl);
		if (!destination) return [];
		const clickUrl =
			typeof link.clickUrl === 'string' && link.clickUrl.startsWith('/api/bio/click/')
				? link.clickUrl
				: null;
		return [{ ...link, destination, clickUrl }];
	});
	const hasMoreLinks = links.length > BIO_LINKS_VISIBLE_BEFORE_MORE;
	const visibleLinks = showAllLinks
		? links
		: links.slice(0, BIO_LINKS_VISIBLE_BEFORE_MORE);
	const hiddenLinkCount = links.length - BIO_LINKS_VISIBLE_BEFORE_MORE;

	return (
		<article
			aria-label={t('bio.public.pageLabel', { username: page.username })}
			className={`bio-page ${bioPaletteClasses(page.theme)}`}
		>
			<div className="bio-page-content mx-auto flex w-full max-w-[42rem] flex-col items-center px-5 py-10 text-center sm:px-8 sm:py-14">
				<div className="bio-avatar" aria-hidden={showAvatar ? undefined : true}>
					{showAvatar && page.avatarUrl ? (
						<img
							src={page.avatarUrl}
							alt={t('bio.public.avatarAlt', { title: displayTitle })}
							width={100}
							height={100}
							decoding="async"
							onError={() => setAvatarFailed(true)}
						/>
					) : (
						<span aria-hidden="true">{initialFor(page.title || page.username)}</span>
					)}
				</div>

				<p className="bio-eyebrow mt-6">@{page.username}</p>
				<h1 className="bio-title mt-3">{displayTitle}</h1>
				{page.description.trim().length > 0 ? (
					<p className="bio-description mt-4 max-w-[46ch]">{page.description}</p>
				) : null}

				{links.length > 0 ? (
					<>
						<ul
							id="bio-public-links"
							aria-label={t('bio.public.linksLabel')}
							className="mt-8 flex w-full max-w-[34rem] flex-col gap-3.5"
						>
							{visibleLinks.map((link, index) => {
								const host = safeBioHost(link.destination);
								return (
									<li key={`${link.destination}-${index}`}>
										<a
											href={link.clickUrl ?? link.destination}
											target="_blank"
											rel="noopener noreferrer nofollow"
											className="bio-link"
										>
											<span className="bio-link-icon" aria-hidden="true">
												<BioIcon icon={link.icon} className="size-5" />
											</span>
											<span className="min-w-0 flex-1">
												<span className="block break-words text-base font-semibold leading-snug">
													{link.title}
												</span>
												{host ? (
													<span className="mt-0.5 block truncate font-mono text-[0.7rem] opacity-60">
														{host}
													</span>
												) : null}
											</span>
											<ArrowUpRight
												className="size-4 shrink-0 opacity-60"
												strokeWidth={2}
												aria-hidden="true"
											/>
										</a>
									</li>
								);
							})}
						</ul>
						{hasMoreLinks ? (
							<button
								type="button"
								className="bio-link mt-3.5 w-full max-w-[34rem] justify-center"
								aria-expanded={showAllLinks}
								aria-controls="bio-public-links"
								aria-label={
									showAllLinks
										? t('bio.public.less')
										: t('bio.public.moreLabel', { count: hiddenLinkCount })
								}
								onClick={() => setShowAllLinks((value) => !value)}
							>
								<span className="break-words text-base font-semibold leading-snug">
									{showAllLinks ? t('bio.public.less') : t('bio.public.more')}
								</span>
								{showAllLinks ? (
									<ChevronUp className="size-4 shrink-0" aria-hidden="true" />
								) : (
									<ChevronDown className="size-4 shrink-0" aria-hidden="true" />
								)}
							</button>
						) : null}
					</>
				) : (
					<p className="bio-empty-links mt-8 w-full max-w-[34rem] px-4 py-6 text-sm">
						{t('bio.public.noLinks')}
					</p>
				)}

				<p className="mt-10 font-mono text-[0.7rem] uppercase tracking-[0.16em] opacity-60">
					thePaste.link/u/{page.username}
				</p>
			</div>
		</article>
	);
}
