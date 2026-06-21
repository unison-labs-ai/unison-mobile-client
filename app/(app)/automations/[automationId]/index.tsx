import { useLocalSearchParams } from "expo-router";

import { AutomationDetailScreen } from "../../../../src/features/automations/automation-detail-screen";

export default function AutomationDetailRoute() {
	const { automationId } = useLocalSearchParams<{ automationId: string }>();

	return <AutomationDetailScreen automationId={automationId} />;
}
