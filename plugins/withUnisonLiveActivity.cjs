const fs = require("node:fs");
const path = require("node:path");
const {
	IOSConfig,
	withDangerousMod,
	withEntitlementsPlist,
	withInfoPlist,
	withXcodeProject,
} = require("expo/config-plugins");

// Capabilities + native sources the Live Activity feature needs on the MAIN app target
// (the parts @bacons/apple-targets, which owns the widget extension, does not touch):
//
//   • the App Group, shared by the app, the Action Button intents, and the widget;
//   • NSSupportsLiveActivities + UnisonAppGroupIdentifier in Info.plist;
//   • the Action Button App Intents Swift, compiled INTO the app target — App Shortcuts
//     in a CocoaPods/framework target are skipped by the App Intents metadata extractor
//     and never surface in Settings → Action Button / the Shortcuts app, so they cannot
//     live in the Expo module pod.
//
// A single fixed App Group is used across build variants (split per-variant later if
// staging/prod must not share state — see docs/plans/ios-action-button-recording.md §6.8).
const APP_GROUP = "group.com.unison.mobilebrain";
const INTENTS_SOURCE = "UnisonRecordingIntents.swift";

function withAppGroupEntitlement(config) {
	return withEntitlementsPlist(config, (cfg) => {
		const existing = cfg.modResults["com.apple.security.application-groups"];
		const groups = Array.isArray(existing) ? existing : [];
		if (!groups.includes(APP_GROUP)) {
			groups.push(APP_GROUP);
		}
		cfg.modResults["com.apple.security.application-groups"] = groups;
		return cfg;
	});
}

function withLiveActivityInfoPlist(config) {
	return withInfoPlist(config, (cfg) => {
		cfg.modResults.NSSupportsLiveActivities = true;
		cfg.modResults.UnisonAppGroupIdentifier = APP_GROUP;
		return cfg;
	});
}

// Copy the App Intents Swift into the main app target's source folder (ios/<App>/).
function withRecordingIntentsSource(config) {
	return withDangerousMod(config, [
		"ios",
		(cfg) => {
			const targetDir = path.join(cfg.modRequest.platformProjectRoot, cfg.modRequest.projectName);
			fs.mkdirSync(targetDir, { recursive: true });
			fs.copyFileSync(path.join(__dirname, INTENTS_SOURCE), path.join(targetDir, INTENTS_SOURCE));
			return cfg;
		},
	]);
}

// Register that Swift file in the main app target's "Compile Sources" build phase, so
// the App Intents metadata extractor processes it and the App Shortcut is discoverable.
function withRecordingIntentsBuildFile(config) {
	return withXcodeProject(config, (cfg) => {
		const project = cfg.modResults;
		const filepath = `${cfg.modRequest.projectName}/${INTENTS_SOURCE}`;
		if (!project.hasFile(filepath)) {
			IOSConfig.XcodeUtils.addBuildSourceFileToGroup({
				filepath,
				groupName: cfg.modRequest.projectName,
				project,
			});
		}
		return cfg;
	});
}

function withUnisonLiveActivity(config) {
	return withRecordingIntentsBuildFile(
		withRecordingIntentsSource(withLiveActivityInfoPlist(withAppGroupEntitlement(config))),
	);
}

module.exports = withUnisonLiveActivity;
