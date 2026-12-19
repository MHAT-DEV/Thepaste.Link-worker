import { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, Route, Routes } from 'react-router';
import { PasswordChangeGate } from './components/auth/PasswordChangeGate';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { DocumentHead } from './components/DocumentHead';
import { LanguagePreferenceSync } from './components/LanguagePreferenceSync';
import { SiteFooter } from './components/SiteFooter';
import { SiteHeader } from './components/SiteHeader';
import { ThemePreferenceSync } from './components/ThemePreferenceSync';
import { RouteFallback } from './components/ui/RouteFallback';
import { AuthProvider } from './lib/auth';
import { lazyNamed } from './lib/lazyNamed';
import { shellClass } from './lib/ui';
import { useThemeSync } from './lib/theme';
import { PERMISSIONS } from './shared/permissions';
import { PermissionRoute } from './components/dashboard/PermissionRoute';
import { HomePage } from './pages/HomePage';
import { NotFoundPage } from './pages/NotFoundPage';

// Route-level code splitting: the public home page stays in the entry chunk,
// every other page (and the dashboard shell) loads on navigation.
const ChangePasswordPage = lazyNamed(() => import('./pages/ChangePasswordPage'), 'ChangePasswordPage');
const LoginPage = lazyNamed(() => import('./pages/LoginPage'), 'LoginPage');
const RegisterPage = lazyNamed(() => import('./pages/RegisterPage'), 'RegisterPage');
const LinksPage = lazyNamed(() => import('./pages/LinksPage'), 'LinksPage');
const PastesPage = lazyNamed(() => import('./pages/PastesPage'), 'PastesPage');
const GuestBioManagePage = lazyNamed(() => import('./pages/GuestBioManagePage'), 'GuestBioManagePage');
const AppealHomePage = lazyNamed(() => import('./pages/appeals/AppealHomePage'), 'AppealHomePage');
const AppealUserPage = lazyNamed(() => import('./pages/appeals/AppealUserPage'), 'AppealUserPage');
const AppealDomainOwnerPage = lazyNamed(
	() => import('./pages/appeals/AppealDomainOwnerPage'),
	'AppealDomainOwnerPage',
);
const AppealStatusPage = lazyNamed(() => import('./pages/appeals/AppealStatusPage'), 'AppealStatusPage');
const DocsHomePage = lazyNamed(() => import('./pages/docs/DocsHomePage'), 'DocsHomePage');
const DocsArticleRoute = lazyNamed(() => import('./pages/docs/DocsArticlePage'), 'DocsArticleRoute');
const DocsNotFoundPage = lazyNamed(() => import('./pages/docs/DocsArticlePage'), 'DocsNotFoundPage');
const FeedbackHomePage = lazyNamed(() => import('./pages/feedback/FeedbackHomePage'), 'FeedbackHomePage');
const FeedbackNewPage = lazyNamed(() => import('./pages/feedback/FeedbackNewPage'), 'FeedbackNewPage');
const FeedbackMinePage = lazyNamed(() => import('./pages/feedback/FeedbackMinePage'), 'FeedbackMinePage');
const FeedbackDetailPage = lazyNamed(
	() => import('./pages/feedback/FeedbackDetailPage'),
	'FeedbackDetailPage',
);
const PublicPastePage = lazyNamed(() => import('./pages/PublicPastePage'), 'PublicPastePage');
const PublicBioPage = lazyNamed(() => import('./pages/PublicBioPage'), 'PublicBioPage');
const DashboardLayout = lazyNamed(
	() => import('./components/dashboard/DashboardLayout'),
	'DashboardLayout',
);
const DashboardOverviewPage = lazyNamed(
	() => import('./pages/DashboardOverviewPage'),
	'DashboardOverviewPage',
);
const DashboardAnalyticsPage = lazyNamed(
	() => import('./pages/DashboardAnalyticsPage'),
	'DashboardAnalyticsPage',
);
const DashboardLinksPage = lazyNamed(() => import('./pages/DashboardLinksPage'), 'DashboardLinksPage');
const DashboardBioPage = lazyNamed(() => import('./pages/DashboardBioPage'), 'DashboardBioPage');
const DashboardPastesPage = lazyNamed(() => import('./pages/DashboardPastesPage'), 'DashboardPastesPage');
const DashboardUsagePage = lazyNamed(() => import('./pages/DashboardUsagePage'), 'DashboardUsagePage');
const DashboardSettingsPage = lazyNamed(
	() => import('./pages/DashboardSettingsPage'),
	'DashboardSettingsPage',
);
const DashboardSecurityPage = lazyNamed(
	() => import('./pages/DashboardSecurityPage'),
	'DashboardSecurityPage',
);
const DashboardFeedbackPage = lazyNamed(
	() => import('./pages/DashboardFeedbackPage'),
	'DashboardFeedbackPage',
);
const DashboardModerationPage = lazyNamed(
	() => import('./pages/DashboardModerationPage'),
	'DashboardModerationPage',
);
const DashboardReportsPage = lazyNamed(
	() => import('./pages/DashboardReportsPage'),
	'DashboardReportsPage',
);
const DashboardSystemPage = lazyNamed(
	() => import('./pages/DashboardSystemPage'),
	'DashboardSystemPage',
);
const DashboardSystemUsersPage = lazyNamed(
	() => import('./pages/DashboardSystemUsersPage'),
	'DashboardSystemUsersPage',
);
const DashboardSystemAuditPage = lazyNamed(
	() => import('./pages/DashboardSystemAuditPage'),
	'DashboardSystemAuditPage',
);
const DashboardSystemAnalyticsPage = lazyNamed(
	() => import('./pages/DashboardSystemAnalyticsPage'),
	'DashboardSystemAnalyticsPage',
);

function SkipLink() {
	const { t } = useTranslation();
	return (
		<a
			href="#main-content"
			className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-pill focus:border focus:border-line focus:bg-surface focus:px-4 focus:py-2 focus:font-semibold focus:text-ink focus:shadow-[var(--shadow-popover)]"
		>
			{t('navigation.skipToContent')}
		</a>
	);
}

export default function App() {
	useThemeSync();

	return (
		<AuthProvider>
			<div className="flex min-h-dvh flex-col">
				<DocumentHead />
				<LanguagePreferenceSync />
				<ThemePreferenceSync />
				<SkipLink />
				<SiteHeader />
				<main
					id="main-content"
					tabIndex={-1}
					className={`${shellClass} flex-1 pt-8 focus-visible:outline-none sm:pt-10 lg:pt-14`}
				>
					<PasswordChangeGate>
						<Suspense fallback={<RouteFallback />}>
							<Routes>
								<Route path="/" element={<HomePage />} />
								<Route path="/login" element={<LoginPage />} />
								<Route path="/register" element={<RegisterPage />} />
								<Route path="/change-password" element={<ChangePasswordPage />} />
								<Route path="/admin" element={<Navigate to="/dashboard/system" replace />} />
								<Route path="/admin/*" element={<Navigate to="/dashboard/system" replace />} />
								<Route path="/links" element={<LinksPage />} />
								<Route path="/pastes" element={<PastesPage />} />
								<Route path="/bio/manage" element={<GuestBioManagePage />} />
								<Route path="/appeal" element={<AppealHomePage />} />
								<Route path="/appeal/user" element={<AppealUserPage />} />
								<Route path="/appeal/domain-owner" element={<AppealDomainOwnerPage />} />
								<Route path="/appeal/status" element={<AppealStatusPage />} />
								<Route path="/docs" element={<DocsHomePage />} />
								<Route
									path="/docs/getting-started"
									element={<DocsArticleRoute fixedSlug="getting-started" />}
								/>
								<Route path="/docs/guides/:slug" element={<DocsArticleRoute section="guides" />} />
								<Route path="/docs/features/:slug" element={<DocsArticleRoute section="features" />} />
								<Route path="/docs/security" element={<DocsArticleRoute fixedSlug="security" />} />
								<Route path="/docs/faq" element={<DocsArticleRoute fixedSlug="faq" />} />
								<Route
									path="/docs/troubleshooting"
									element={<DocsArticleRoute fixedSlug="troubleshooting" />}
								/>
								<Route path="/docs/changelog" element={<DocsArticleRoute fixedSlug="changelog" />} />
								<Route path="/docs/*" element={<DocsNotFoundPage />} />
								<Route path="/feedback" element={<FeedbackHomePage />} />
								<Route path="/feedback/new" element={<FeedbackNewPage />} />
								<Route path="/feedback/mine" element={<FeedbackMinePage />} />
								<Route path="/feedback/:reference" element={<FeedbackDetailPage />} />
								<Route path="/p/:pasteId" element={<PublicPastePage />} />
								<Route path="/u/:username" element={<PublicBioPage />} />
								<Route
									path="/dashboard"
									element={
										<ProtectedRoute>
											<DashboardLayout />
										</ProtectedRoute>
									}
								>
									<Route index element={<DashboardOverviewPage />} />
									<Route path="analytics" element={<DashboardAnalyticsPage />} />
									<Route path="links" element={<DashboardLinksPage />} />
									<Route path="pages" element={<DashboardBioPage />} />
									<Route path="pastes" element={<DashboardPastesPage />} />
									<Route path="usage" element={<DashboardUsagePage />} />
									<Route path="settings" element={<DashboardSettingsPage />} />
									<Route path="security" element={<DashboardSecurityPage />} />
									<Route path="feedback" element={<DashboardFeedbackPage />} />
									<Route
										path="moderation"
										element={
											<PermissionRoute permission={PERMISSIONS.moderationRead}>
												<DashboardModerationPage />
											</PermissionRoute>
										}
									/>
									<Route
										path="reports"
										element={
											<PermissionRoute permission={PERMISSIONS.moderationRead}>
												<DashboardReportsPage />
											</PermissionRoute>
										}
									/>
									<Route
										path="system"
										element={
											<PermissionRoute permission={PERMISSIONS.systemRead}>
												<DashboardSystemPage />
											</PermissionRoute>
										}
									/>
									<Route
										path="system/users"
										element={
											<PermissionRoute permission={PERMISSIONS.usersRead}>
												<DashboardSystemUsersPage />
											</PermissionRoute>
										}
									/>
									<Route
										path="system/audit"
										element={
											<PermissionRoute permission={PERMISSIONS.auditRead}>
												<DashboardSystemAuditPage />
											</PermissionRoute>
										}
									/>
									<Route
										path="system/analytics"
										element={
											<PermissionRoute permission={PERMISSIONS.systemRead}>
												<DashboardSystemAnalyticsPage />
											</PermissionRoute>
										}
									/>
								</Route>
								<Route path="*" element={<NotFoundPage />} />
							</Routes>
						</Suspense>
					</PasswordChangeGate>
				</main>
				<SiteFooter />
			</div>
		</AuthProvider>
	);
}
