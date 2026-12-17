import { useTranslation } from 'react-i18next';
import { Route, Routes } from 'react-router';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { DocumentHead } from './components/DocumentHead';
import { LanguagePreferenceSync } from './components/LanguagePreferenceSync';
import { SiteFooter } from './components/SiteFooter';
import { SiteHeader } from './components/SiteHeader';
import { ThemePreferenceSync } from './components/ThemePreferenceSync';
import { AuthProvider } from './lib/auth';
import { shellClass } from './lib/ui';
import { useThemeSync } from './lib/theme';
import { DashboardBioPage } from './pages/DashboardBioPage';
import { DashboardLayout } from './components/dashboard/DashboardLayout';
import { DashboardLinksPage } from './pages/DashboardLinksPage';
import { DashboardOverviewPage } from './pages/DashboardOverviewPage';
import { DashboardSettingsPage } from './pages/DashboardSettingsPage';
import { DashboardPastesPage } from './pages/DashboardPastesPage';
import { GuestBioManagePage } from './pages/GuestBioManagePage';
import { HomePage } from './pages/HomePage';
import { AppealHomePage } from './pages/appeals/AppealHomePage';
import { AppealUserPage } from './pages/appeals/AppealUserPage';
import { AppealDomainOwnerPage } from './pages/appeals/AppealDomainOwnerPage';
import { AppealStatusPage } from './pages/appeals/AppealStatusPage';
import { LinksPage } from './pages/LinksPage';
import { LoginPage } from './pages/LoginPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { PastesPage } from './pages/PastesPage';
import { PublicBioPage } from './pages/PublicBioPage';
import { PublicPastePage } from './pages/PublicPastePage';
import { RegisterPage } from './pages/RegisterPage';
import { DocsArticleRoute, DocsNotFoundPage } from './pages/docs/DocsArticlePage';
import { DocsHomePage } from './pages/docs/DocsHomePage';
import { FeedbackDetailPage } from './pages/feedback/FeedbackDetailPage';
import { FeedbackHomePage } from './pages/feedback/FeedbackHomePage';
import { FeedbackMinePage } from './pages/feedback/FeedbackMinePage';
import { FeedbackNewPage } from './pages/feedback/FeedbackNewPage';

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
					<Routes>
						<Route path="/" element={<HomePage />} />
						<Route path="/login" element={<LoginPage />} />
						<Route path="/register" element={<RegisterPage />} />
						<Route path="/links" element={<LinksPage />} />
						<Route path="/pastes" element={<PastesPage />} />
						<Route path="/bio/manage" element={<GuestBioManagePage />} />
						<Route path="/appeal" element={<AppealHomePage />} />
						<Route path="/appeal/user" element={<AppealUserPage />} />
						<Route path="/appeal/domain-owner" element={<AppealDomainOwnerPage />} />
						<Route path="/appeal/status" element={<AppealStatusPage />} />
						<Route path="/docs" element={<DocsHomePage />} />
						<Route path="/docs/getting-started" element={<DocsArticleRoute fixedSlug="getting-started" />} />
						<Route path="/docs/guides/:slug" element={<DocsArticleRoute section="guides" />} />
						<Route path="/docs/features/:slug" element={<DocsArticleRoute section="features" />} />
						<Route path="/docs/security" element={<DocsArticleRoute fixedSlug="security" />} />
						<Route path="/docs/faq" element={<DocsArticleRoute fixedSlug="faq" />} />
						<Route path="/docs/troubleshooting" element={<DocsArticleRoute fixedSlug="troubleshooting" />} />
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
							<Route path="links" element={<DashboardLinksPage />} />
							<Route path="pages" element={<DashboardBioPage />} />
							<Route path="pastes" element={<DashboardPastesPage />} />
							<Route path="settings" element={<DashboardSettingsPage />} />
						</Route>
						<Route path="*" element={<NotFoundPage />} />
					</Routes>
				</main>
				<SiteFooter />
			</div>
		</AuthProvider>
	);
}
