import { HomeSectionListScreen } from "../../../src/features/home/section-list-screen";

export default function NotificationsRoute() {
	return (
		<HomeSectionListScreen
			emptyBody="Notifications from your agent and sources show up here."
			sectionId="notifications"
			title="Notifications"
		/>
	);
}
