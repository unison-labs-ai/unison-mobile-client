import { HomeSectionListScreen } from "../../src/features/home/section-list-screen";

export default function ReviewRoute() {
	return (
		<HomeSectionListScreen
			emptyBody="Agent work waiting on you — approvals and items ready for review — shows up here."
			sectionId="ready_for_review"
			title="Ready for review"
		/>
	);
}
