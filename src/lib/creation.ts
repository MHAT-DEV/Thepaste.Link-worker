export type CreationMode = 'links' | 'pastes';
export type WorkspaceTab = CreationMode | 'bio';

export interface CreationFormKeys {
	links: number;
	pastes: number;
}

export const WORKSPACE_TAB_STORAGE_KEY = 'thepaste:workspace-tab';

function getStorage(): { getItem(key: string): string | null; setItem(key: string, value: string): void } | undefined {
	return (
		globalThis as unknown as {
			localStorage?: { getItem(key: string): string | null; setItem(key: string, value: string): void };
		}
	).localStorage;
}

export function isWorkspaceTab(value: unknown): value is WorkspaceTab {
	return value === 'links' || value === 'pastes' || value === 'bio';
}

export function readWorkspaceTabPreference(): WorkspaceTab | null {
	const storage = getStorage();
	if (!storage) return null;
	try {
		const value = storage.getItem(WORKSPACE_TAB_STORAGE_KEY);
		return isWorkspaceTab(value) ? value : null;
	} catch {
		return null;
	}
}

export function writeWorkspaceTabPreference(tab: WorkspaceTab): void {
	const storage = getStorage();
	if (!storage) return;
	try {
		storage.setItem(WORKSPACE_TAB_STORAGE_KEY, tab);
	} catch {
		// Preference storage is optional; failure never blocks the workspace.
	}
}

export function advanceCreationKey(keys: CreationFormKeys, mode: CreationMode): CreationFormKeys {
	return { ...keys, [mode]: keys[mode] + 1 };
}

/** Anchors used across the app map to the workspace tab that owns them. */
export function workspaceTabFromHash(hash: string): WorkspaceTab | null {
	switch (hash.toLowerCase()) {
		case '#shortener':
			return 'links';
		case '#pastebin':
			return 'pastes';
		case '#bio':
			return 'bio';
		default:
			return null;
	}
}
