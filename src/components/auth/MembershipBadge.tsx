import { MEMBER_TIER_BADGES, type MemberTier } from '../../shared/membership';
import { Badge } from '../ui/Badge';
import type { BadgeTone } from '../../lib/ui';

const TIER_TONES: Record<MemberTier, BadgeTone> = {
	free: 'neutral',
	mod: 'brand',
	admin: 'accent',
};

export function MembershipBadge({
	membership,
	className,
}: {
	membership: MemberTier;
	className?: string;
}) {
	return (
		<Badge tone={TIER_TONES[membership]} className={className}>
			{MEMBER_TIER_BADGES[membership]}
		</Badge>
	);
}
