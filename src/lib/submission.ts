/**
 * Synchronous single-flight guard for form submissions. React state updates
 * are asynchronous, so a ref-backed lock prevents duplicate network requests.
 */
export interface SubmissionLock {
	tryAcquire(): boolean;
	release(): void;
	isLocked(): boolean;
}

export function createSubmissionLock(): SubmissionLock {
	let locked = false;
	return {
		tryAcquire() {
			if (locked) return false;
			locked = true;
			return true;
		},
		release() {
			locked = false;
		},
		isLocked() {
			return locked;
		},
	};
}
