import { type QueryKey, useQuery } from "@tanstack/react-query";
import { useCallback } from "react";

import { useAuth } from "../features/auth/auth-context";
import { MobileApiError } from "./api";

export type ApiQueryState<T> = {
	data: T | null;
	error: string | null;
	loading: boolean;
	refresh: () => Promise<void>;
};

/**
 * Read a server resource through TanStack Query while keeping the old seam's
 * shape ({@link ApiQueryState}). The fetcher receives the live access token, so
 * callers never touch auth; a 401 triggers one auth refresh in this single
 * place. `loading` is true only on the very first load — a revalidation keeps
 * the previous data on screen (stale-while-revalidate) instead of flashing a
 * spinner, which is the behaviour change that kills the "spinner on every
 * navigation" symptom.
 *
 * Pass `enabled: false` (or stay signed out) to keep the query idle.
 */
export function useApiQuery<T>(
	queryKey: QueryKey,
	fetcher: (token: string) => Promise<T>,
	options: { enabled?: boolean; staleTime?: number } = {},
): ApiQueryState<T> {
	const { refresh: refreshAuth, session } = useAuth();
	const token = session?.access_token ?? null;
	const enabled = token !== null && (options.enabled ?? true);

	const query = useQuery({
		enabled,
		queryFn: async () => {
			if (!token) {
				throw new Error("Not authenticated.");
			}

			try {
				return await fetcher(token);
			} catch (caught) {
				if (caught instanceof MobileApiError && caught.status === 401) {
					refreshAuth();
				}

				throw caught;
			}
		},
		queryKey,
		staleTime: options.staleTime,
	});

	// `refetch` is referentially stable across renders, so a memoized `refresh`
	// lets callers thread it through dependency arrays without churn (the old
	// seam's `refresh` was stable too).
	const { refetch } = query;
	const refresh = useCallback(async () => {
		await refetch();
	}, [refetch]);

	return {
		data: query.data ?? null,
		error: query.error ? query.error.message : null,
		loading: query.isLoading,
		refresh,
	};
}
