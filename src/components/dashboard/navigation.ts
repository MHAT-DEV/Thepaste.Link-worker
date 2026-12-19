import {
	ChartColumn,
	ChartPie,
	ClipboardPaste,
	Contact,
	Gauge,
	LayoutDashboard,
	Link2,
	MessageSquare,
	ScrollText,
	ServerCog,
	Settings,
	ShieldAlert,
	ShieldCheck,
	Users,
	type LucideIcon,
} from 'lucide-react';
import { PERMISSIONS, type Permission } from '../../shared/permissions';

export interface DashboardNavItem {
	to: string;
	key: string;
	icon: LucideIcon;
	permission: Permission;
	end?: boolean;
}

export interface DashboardNavGroup {
	key: string;
	permission?: Permission;
	items: readonly DashboardNavItem[];
}

/** Single source of truth for dashboard visibility. The Worker re-checks every permission. */
export const DASHBOARD_NAV_GROUPS: readonly DashboardNavGroup[] = [
	{
		key: 'member',
		items: [
			{ to: '/dashboard', key: 'overview', icon: LayoutDashboard, end: true, permission: PERMISSIONS.dashboardRead },
			{ to: '/dashboard/analytics', key: 'analytics', icon: ChartColumn, permission: PERMISSIONS.dashboardRead },
			{ to: '/dashboard/links', key: 'links', icon: Link2, permission: PERMISSIONS.linksRead },
			{ to: '/dashboard/pastes', key: 'pastes', icon: ClipboardPaste, permission: PERMISSIONS.pastesRead },
			{ to: '/dashboard/pages', key: 'pages', icon: Contact, permission: PERMISSIONS.bioRead },
			{ to: '/dashboard/usage', key: 'usage', icon: Gauge, permission: PERMISSIONS.dashboardRead },
			{ to: '/dashboard/settings', key: 'settings', icon: Settings, permission: PERMISSIONS.dashboardRead },
			{ to: '/dashboard/security', key: 'security', icon: ShieldCheck, permission: PERMISSIONS.dashboardRead },
			{ to: '/dashboard/feedback', key: 'feedback', icon: MessageSquare, permission: PERMISSIONS.feedbackRead },
		],
	},
	{
		key: 'moderation',
		permission: PERMISSIONS.moderationRead,
		items: [
			{ to: '/dashboard/moderation', key: 'moderation', icon: ShieldAlert, permission: PERMISSIONS.moderationRead },
		],
	},
	{
		key: 'system',
		permission: PERMISSIONS.systemRead,
		items: [
			{ to: '/dashboard/system', key: 'system', icon: ServerCog, end: true, permission: PERMISSIONS.systemRead },
			{ to: '/dashboard/system/analytics', key: 'systemAnalytics', icon: ChartPie, permission: PERMISSIONS.systemRead },
			{ to: '/dashboard/system/users', key: 'users', icon: Users, permission: PERMISSIONS.usersRead },
			{ to: '/dashboard/system/audit', key: 'audit', icon: ScrollText, permission: PERMISSIONS.auditRead },
		],
	},
];
