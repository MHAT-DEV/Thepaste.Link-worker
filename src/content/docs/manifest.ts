/**
 * Documentation metadata. Article prose lives in Markdown files next to this
 * module (en/<slug>.md, th/<slug>.md); UI copy lives in src/locales/<lang>/common.json.
 */

export type DocsLanguage = 'en' | 'th';

export type DocsCategoryId = 'start' | 'guides' | 'features' | 'trust' | 'help';

export interface DocsCategory {
	id: DocsCategoryId;
	order: number;
	title: Record<DocsLanguage, string>;
	description: Record<DocsLanguage, string>;
}

export interface DocsArticleMeta {
	id: string;
	/** File stem relative to the language directory, without the .md suffix. */
	slug: string;
	/** Public SPA route for this article. */
	path: string;
	categoryId: DocsCategoryId;
	order: number;
	updatedAt: string;
	tags: readonly string[];
	related: readonly string[];
	title: Record<DocsLanguage, string>;
	description: Record<DocsLanguage, string>;
}

export const DOCS_CATEGORIES: readonly DocsCategory[] = [
	{
		id: 'start',
		order: 1,
		title: { en: 'Getting started', th: 'เริ่มต้นใช้งาน' },
		description: {
			en: 'Platform basics, accounts, and preferences.',
			th: 'พื้นฐานแพลตฟอร์ม บัญชี และการตั้งค่า',
		},
	},
	{
		id: 'guides',
		order: 2,
		title: { en: 'User guides', th: 'คู่มือการใช้งาน' },
		description: {
			en: 'Step-by-step walkthroughs for everyday tasks.',
			th: 'ขั้นตอนการใช้งานสำหรับงานประจำวัน',
		},
	},
	{
		id: 'features',
		order: 3,
		title: { en: 'Feature reference', th: 'เอกสารอ้างอิงฟีเจอร์' },
		description: {
			en: 'Quotas, visibility rules, protection, and limits.',
			th: 'โควตา กติกาการมองเห็น การป้องกัน และขีดจำกัด',
		},
	},
	{
		id: 'trust',
		order: 4,
		title: { en: 'Security & privacy', th: 'ความปลอดภัยและความเป็นส่วนตัว' },
		description: {
			en: 'Safety checks, reporting, appeals, and account security.',
			th: 'การตรวจสอบความปลอดภัย การรายงาน การอุทธรณ์ และความปลอดภัยของบัญชี',
		},
	},
	{
		id: 'help',
		order: 5,
		title: { en: 'Help & updates', th: 'ช่วยเหลือและอัปเดต' },
		description: {
			en: 'FAQ, troubleshooting, and release notes.',
			th: 'คำถามที่พบบ่อย การแก้ปัญหา และบันทึกการเปลี่ยนแปลง',
		},
	},
];

export const DOCS_SLUG_ALIASES: Readonly<Record<string, string>> = {
	'guides/creating-a-paste': 'guides/creating-a-text-share',
	'features/pastebin': 'features/text-sharing',
};

export function resolveDocsSlug(slug: string): string {
	return DOCS_SLUG_ALIASES[slug] ?? slug;
}

export const DOCS_ARTICLES: readonly DocsArticleMeta[] = [
	{
		id: 'getting-started',
		slug: 'getting-started',
		path: '/docs/getting-started',
		categoryId: 'start',
		order: 1,
		updatedAt: '2026-12-17',
		tags: ['account', 'guest', 'member', 'navigation', 'language', 'theme'],
		related: ['features/dashboard-management', 'guides/creating-a-short-link', 'faq'],
		title: { en: 'Getting Started', th: 'เริ่มต้นใช้งาน' },
		description: {
			en: 'Learn the platform, create an account, and find your way around guest and member navigation.',
			th: 'ทำความรู้จักแพลตฟอร์ม สร้างบัญชี และเข้าใจเส้นทางของผู้เยี่ยมชมและสมาชิก',
		},
	},
	{
		id: 'guides/creating-a-short-link',
		slug: 'guides/creating-a-short-link',
		path: '/docs/guides/creating-a-short-link',
		categoryId: 'guides',
		order: 1,
		updatedAt: '2026-12-17',
		tags: ['short url', 'alias', 'countdown', 'password'],
		related: ['features/short-url', 'features/dashboard-management', 'guides/creating-a-text-share'],
		title: { en: 'Create and Share a Short Link', th: 'สร้างและแชร์ลิงก์สั้น' },
		description: {
			en: 'Turn a long address into a short link, optionally add a password, and share the result safely.',
			th: 'เปลี่ยนที่อยู่ยาวให้เป็นลิงก์สั้น ใส่รหัสผ่านได้ถ้าต้องการ และแชร์ผลลัพธ์อย่างปลอดภัย',
		},
	},
	{
		id: 'guides/creating-a-text-share',
		slug: 'guides/creating-a-text-share',
		path: '/docs/guides/creating-a-text-share',
		categoryId: 'guides',
		order: 2,
		updatedAt: '2026-12-17',
		tags: ['text sharing', 'formats', 'markdown', 'expiration', 'visibility'],
		related: ['features/text-sharing', 'guides/creating-a-short-link', 'faq'],
		title: { en: 'Create and Share Text', th: 'สร้างและแชร์ข้อความ' },
		description: {
			en: 'Save plain text, formatted text, code, structured data, or Markdown, choose a format, visibility and expiry.',
			th: 'บันทึกข้อความล้วน ข้อความจัดรูปแบบ โค้ด ข้อมูลมีโครงสร้าง หรือมาร์กดาวน์ เลือกรูปแบบ การมองเห็นและวันหมดอายุ',
		},
	},
	{
		id: 'guides/creating-a-bio-page',
		slug: 'guides/creating-a-bio-page',
		path: '/docs/guides/creating-a-bio-page',
		categoryId: 'guides',
		order: 3,
		updatedAt: '2026-12-17',
		tags: ['bio', 'avatar', 'links', 'claim'],
		related: ['features/bio-pages', 'features/dashboard-management', 'faq'],
		title: { en: 'Build and Manage a Bio Page', th: 'สร้างและจัดการหน้าโปรไฟล์' },
		description: {
			en: 'Create a profile, add links, choose an avatar, publish it, or claim a guest page after signing in.',
			th: 'สร้างโปรไฟล์ เพิ่มลิงก์ เลือกรูปโปรไฟล์ เผยแพร่ หรือเคลมหน้าของผู้เยี่ยมชมหลังเข้าสู่ระบบ',
		},
	},
	{
		id: 'features/short-url',
		slug: 'features/short-url',
		path: '/docs/features/short-url',
		categoryId: 'features',
		order: 1,
		updatedAt: '2026-12-17',
		tags: ['short url', 'quota', 'interstitial', 'password', 'safety'],
		related: ['guides/creating-a-short-link', 'security', 'guides/creating-a-text-share'],
		title: { en: 'Short URL Reference', th: 'เอกสารอ้างอิงลิงก์สั้น' },
		description: {
			en: 'Quotas, aliases, countdown interstitials, password protection, and the current link-safety status.',
			th: 'โควตา ชื่อย่อ หน้านับถอยหลัง การป้องกันด้วยรหัสผ่าน และสถานะความปลอดภัยของลิงก์ในปัจจุบัน',
		},
	},
	{
		id: 'features/text-sharing',
		slug: 'features/text-sharing',
		path: '/docs/features/text-sharing',
		categoryId: 'features',
		order: 2,
		updatedAt: '2026-12-17',
		tags: ['text sharing', 'formats', 'visibility', 'expiration', 'password', 'markdown'],
		related: ['guides/creating-a-text-share', 'guides/creating-a-short-link', 'faq'],
		title: { en: 'Text Sharing Reference', th: 'เอกสารอ้างอิงการแชร์ข้อความ' },
		description: {
			en: 'Supported text formats, Public/Unlisted/Private visibility, expiry windows, size limits, and safe rendering.',
			th: 'รูปแบบข้อความที่รองรับ การมองเห็นแบบสาธารณะ/ไม่แสดงในรายการ/ส่วนตัว วันหมดอายุ ขนาดสูงสุด และการแสดงผลอย่างปลอดภัย',
		},
	},
	{
		id: 'features/feedback',
		slug: 'features/feedback',
		path: '/docs/features/feedback',
		categoryId: 'features',
		order: 5,
		updatedAt: '2026-12-17',
		tags: ['feedback', 'statuses', 'comments', 'voting', 'moderation'],
		related: ['features/dashboard-management', 'security', 'troubleshooting'],
		title: { en: 'Feedback Centre Reference', th: 'เอกสารอ้างอิงศูนย์ข้อเสนอแนะ' },
		description: {
			en: 'Submit feedback, track categories and statuses, understand public/private visibility, and use comments and voting.',
			th: 'ส่งข้อเสนอแนะ ติดตามหมวดหมู่และสถานะ เข้าใจการมองเห็นสาธารณะ/ส่วนตัว และใช้ความคิดเห็นกับการโหวต',
		},
	},
	{
		id: 'features/sharing',
		slug: 'features/sharing',
		path: '/docs/features/sharing',
		categoryId: 'features',
		order: 6,
		updatedAt: '2026-12-19',
		tags: ['share', 'native share', 'social', 'open graph', 'preview'],
		related: ['features/short-url', 'features/text-sharing', 'features/bio-pages'],
		title: { en: 'Sharing Reference', th: 'เอกสารอ้างอิงการแชร์' },
		description: {
			en: 'Native device sharing, the fallback share menu, canonical URLs, and safe social preview metadata.',
			th: 'การแชร์ผ่านอุปกรณ์ เมนูแชร์สำรอง URL มาตรฐาน และข้อมูลตัวอย่างลิงก์บนโซเชียลอย่างปลอดภัย',
		},
	},
	{
		id: 'features/analytics',
		slug: 'features/analytics',
		path: '/docs/features/analytics',
		categoryId: 'features',
		order: 7,
		updatedAt: '2026-12-19',
		tags: ['analytics', 'delay', 'privacy', 'views', 'unique visitors', 'retention'],
		related: ['features/dashboard-management', 'security', 'faq'],
		title: { en: 'Analytics Reference', th: 'เอกสารอ้างอิงสถิติ' },
		description: {
			en: 'First-party statistics with a mandatory 24-hour delay, metric definitions, privacy, retention, and reporting periods.',
			th: 'สถิติจากระบบของเราเองที่ล่าช้า 24 ชั่วโมง ความหมายของตัวชี้วัด ความเป็นส่วนตัว ระยะเก็บข้อมูล และช่วงรายงาน',
		},
	},
	{
		id: 'features/bio-pages',
		slug: 'features/bio-pages',
		path: '/docs/features/bio-pages',
		categoryId: 'features',
		order: 3,
		updatedAt: '2026-12-17',
		tags: ['bio', 'quota', 'avatar', 'publishing', 'password', 'claim'],
		related: ['guides/creating-a-bio-page', 'features/dashboard-management', 'security'],
		title: { en: 'Bio Pages Reference', th: 'เอกสารอ้างอิงหน้าโปรไฟล์' },
		description: {
			en: 'Profile limits, multiple pages, avatars, publishing rules, password protection, and guest claiming.',
			th: 'ขีดจำกัดโปรไฟล์ หลายหน้า รูปโปรไฟล์ การเผยแพร่ รหัสผ่าน และการเคลมหน้าของผู้เยี่ยมชม',
		},
	},
	{
		id: 'features/dashboard-management',
		slug: 'features/dashboard-management',
		path: '/docs/features/dashboard-management',
		categoryId: 'features',
		order: 4,
		updatedAt: '2026-12-17',
		tags: ['dashboard', 'management', 'permissions', 'settings', 'account'],
		related: ['getting-started', 'guides/creating-a-short-link', 'security'],
		title: { en: 'Dashboard and Management Reference', th: 'เอกสารอ้างอิงแดชบอร์ดและการจัดการ' },
		description: {
			en: 'Member Dashboard sections, the guest Management menu, permissions, and account settings.',
			th: 'ส่วนต่าง ๆ ของแดชบอร์ดสมาชิก เมนูการจัดการของผู้เยี่ยมชม สิทธิ์การใช้งาน และการตั้งค่าบัญชี',
		},
	},
	{
		id: 'security',
		slug: 'security',
		path: '/docs/security',
		categoryId: 'trust',
		order: 1,
		updatedAt: '2026-12-17',
		tags: ['security', 'privacy', 'policy', 'appeals', 'reports', 'warnings'],
		related: ['features/short-url', 'features/dashboard-management', 'troubleshooting'],
		title: { en: 'Security & Privacy', th: 'ความปลอดภัยและความเป็นส่วนตัว' },
		description: {
			en: 'Threat classifications, policies, warnings, reporting, appeals, and how account data is protected.',
			th: 'การจำแนกภัยคุกคาม นโยบาย คำเตือน การรายงาน การอุทธรณ์ และวิธีปกป้องข้อมูลบัญชี',
		},
	},
	{
		id: 'faq',
		slug: 'faq',
		path: '/docs/faq',
		categoryId: 'help',
		order: 1,
		updatedAt: '2026-12-17',
		tags: ['faq', 'help', 'answers'],
		related: ['getting-started', 'troubleshooting', 'security'],
		title: { en: 'Frequently Asked Questions', th: 'คำถามที่พบบ่อย' },
		description: {
			en: 'Short, practical answers about accounts, quotas, passwords, warnings, privacy, and deleting content.',
			th: 'คำตอบสั้นและใช้งานได้จริงเกี่ยวกับบัญชี โควตา รหัสผ่าน คำเตือน ความเป็นส่วนตัว และการลบเนื้อหา',
		},
	},
	{
		id: 'troubleshooting',
		slug: 'troubleshooting',
		path: '/docs/troubleshooting',
		categoryId: 'help',
		order: 2,
		updatedAt: '2026-12-17',
		tags: ['troubleshooting', 'errors', 'support', 'login'],
		related: ['faq', 'getting-started', 'security'],
		title: { en: 'Troubleshooting', th: 'การแก้ปัญหา' },
		description: {
			en: 'Fix common sign-in, quota, password, avatar upload, and access problems before contacting support.',
			th: 'แก้ปัญหาการเข้าสู่ระบบ โควตา รหัสผ่าน การอัปโหลด และการเข้าถึงที่พบบ่อยก่อนติดต่อฝ่ายช่วยเหลือ',
		},
	},
	{
		id: 'changelog',
		slug: 'changelog',
		path: '/docs/changelog',
		categoryId: 'help',
		order: 3,
		updatedAt: '2026-12-17',
		tags: ['changelog', 'updates', 'release'],
		related: ['getting-started', 'features/dashboard-management', 'security'],
		title: { en: 'Changelog', th: 'บันทึกการเปลี่ยนแปลง' },
		description: {
			en: 'What changed in the current thePaste.link release and which features are not available yet.',
			th: 'สิ่งที่เปลี่ยนแปลงใน thePaste.link เวอร์ชันปัจจุบัน และฟีเจอร์ใดที่ยังไม่พร้อมใช้งาน',
		},
	},
];

export function isDocsLanguage(value: unknown): value is DocsLanguage {
	return value === 'en' || value === 'th';
}

export function getDocsCategory(categoryId: DocsCategoryId): DocsCategory {
	const category = DOCS_CATEGORIES.find((entry) => entry.id === categoryId);
	if (!category) throw new Error(`Unknown docs category: ${categoryId}`);
	return category;
}

export function getOrderedDocsArticles(): readonly DocsArticleMeta[] {
	const categoryOrder = new Map(DOCS_CATEGORIES.map((category) => [category.id, category.order]));
	return [...DOCS_ARTICLES].sort((a, b) => {
		const categoryDelta =
			(categoryOrder.get(a.categoryId) ?? 0) - (categoryOrder.get(b.categoryId) ?? 0);
		return categoryDelta !== 0 ? categoryDelta : a.order - b.order;
	});
}

export function getDocsArticlesForCategory(categoryId: DocsCategoryId): readonly DocsArticleMeta[] {
	return getOrderedDocsArticles().filter((article) => article.categoryId === categoryId);
}

export function getDocsArticleMeta(slug: string): DocsArticleMeta | undefined {
	const resolved = resolveDocsSlug(slug);
	return DOCS_ARTICLES.find((article) => article.slug === resolved);
}

export function getDocsArticleByPath(pathname: string): DocsArticleMeta | undefined {
	const normalized = pathname.replace(/\/+$/, '') || '/docs';
	return DOCS_ARTICLES.find((article) => article.path === normalized);
}
