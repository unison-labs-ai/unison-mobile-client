import { HomeSectionListScreen } from "../../../src/features/home/section-list-screen";

export default function RemindersRoute() {
	return (
		<HomeSectionListScreen
			emptyBody="Reminders you or your agent set show up here."
			sectionId="reminders"
			title="Reminders"
		/>
	);
}
