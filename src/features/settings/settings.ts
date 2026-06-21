import type { RawAudioRetention } from "@unison/contracts";

export const rawAudioRetentionOptions: Array<{
	label: string;
	value: RawAudioRetention;
}> = [
	{ label: "None", value: "none" },
	{ label: "Until transcript", value: "until_transcribed" },
	{ label: "Keep", value: "keep" },
] as const;
