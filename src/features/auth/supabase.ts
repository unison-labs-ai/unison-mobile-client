import "react-native-url-polyfill/auto";

import { createClient } from "@supabase/supabase-js";

import { mobileEnv } from "../../lib/env";
import { appStorage } from "../../lib/storage";

export const supabase = createClient(
	mobileEnv.supabaseUrl || "http://127.0.0.1:54321",
	mobileEnv.supabasePublishableKey || "missing-publishable-key",
	{
		auth: {
			autoRefreshToken: true,
			detectSessionInUrl: false,
			persistSession: true,
			storage: appStorage,
		},
	},
);
