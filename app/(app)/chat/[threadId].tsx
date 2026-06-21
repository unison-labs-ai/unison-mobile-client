import { Redirect, useLocalSearchParams } from "expo-router";

// Legacy deep-link shim: stored push payloads and old links still say
// /chat/:threadId. Sessions are canonical (decisions.md MD-8) — forward them.
// "new" maps to the session sheet's draft segment; drafts and sessions are the
// same surface now (MD-7).
export default function LegacyChatRedirect() {
	const { threadId } = useLocalSearchParams<{ threadId: string }>();

	const sessionId = !threadId || threadId === "new" ? "new" : threadId;

	return <Redirect href={{ params: { sessionId }, pathname: "/sessions/[sessionId]" }} />;
}
