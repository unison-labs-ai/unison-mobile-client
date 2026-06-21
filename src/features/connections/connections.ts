export type ConnectionProvider =
	| "github"
	| "google"
	| "granola"
	| "linear"
	| "slack"
	| "telegram";

export const connectionProviders: Array<{
	description: string;
	href: `/connections/${ConnectionProvider}`;
	label: string;
	provider: ConnectionProvider;
}> = [
	{
		description: "Gmail and Calendar source events",
		href: "/connections/google",
		label: "Google",
		provider: "google",
	},
	{
		description: "Meeting notes, summaries, and transcripts",
		href: "/connections/granola",
		label: "Granola",
		provider: "granola",
	},
	{
		description: "Workspace messages and mentions",
		href: "/connections/slack",
		label: "Slack",
		provider: "slack",
	},
	{
		description: "Issues, projects, and comments",
		href: "/connections/linear",
		label: "Linear",
		provider: "linear",
	},
	{
		description: "Repository notifications",
		href: "/connections/github",
		label: "GitHub",
		provider: "github",
	},
	{
		description: "Messages you send the bot reach your brain",
		href: "/connections/telegram",
		label: "Telegram",
		provider: "telegram",
	},
] as const;

export function connectionLabel(provider: ConnectionProvider): string {
	return connectionProviders.find((item) => item.provider === provider)?.label ?? provider;
}
