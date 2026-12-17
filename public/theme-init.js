(function () {
	try {
		var stored = window.localStorage.getItem('thepaste:theme');
		var preference =
			stored === 'light' || stored === 'dark' || stored === 'system' ? stored : 'system';
		var prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
		var theme = preference === 'system' ? (prefersDark ? 'dark' : 'light') : preference;
		document.documentElement.dataset.theme = theme;
		document.documentElement.dataset.themePreference = preference;
		var meta = document.querySelector('meta[name="theme-color"]');
		if (meta) meta.setAttribute('content', theme === 'dark' ? '#06070f' : '#f5f6fc');
	} catch (_error) {
		document.documentElement.dataset.theme = 'light';
		document.documentElement.dataset.themePreference = 'system';
	}
})();
