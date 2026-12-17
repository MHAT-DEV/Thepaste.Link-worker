export async function copyTextToClipboard(value: string): Promise<boolean> {
	try {
		const scope = globalThis as {
			navigator?: { clipboard?: { writeText(text: string): Promise<void> } };
		};
		if (!scope.navigator?.clipboard) return false;
		await scope.navigator.clipboard.writeText(value);
		return true;
	} catch {
		return false;
	}
}
