import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

/**
 * Creates a route-level lazy component from a module with named exports.
 *
 * Kept intentionally small so every lazy route uses the same loading contract
 * and Vite emits one chunk per dynamic import.
 */
export function lazyNamed<
	Modules extends Record<string, ComponentType<any>>,
	Name extends keyof Modules & string,
>(loader: () => Promise<Modules>, exportName: Name): LazyExoticComponent<Modules[Name]> {
	return lazy(async () => ({ default: (await loader())[exportName] })) as LazyExoticComponent<
		Modules[Name]
	>;
}
