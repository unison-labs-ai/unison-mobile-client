import { expect, test } from "bun:test";

import {
	dispatchRecordingCommand,
	recordingControlsRegistered,
	registerRecordingControls,
} from "./recording-control";

test("dispatch is a no-op until controls are registered", () => {
	expect(recordingControlsRegistered()).toBe(false);
	// Must not throw with nothing registered.
	dispatchRecordingCommand("start");
	dispatchRecordingCommand("stop");
});

test("registered controls receive start and stop, then unregister cleanly", () => {
	const calls: string[] = [];
	const unregister = registerRecordingControls({
		start: () => calls.push("start"),
		stop: () => calls.push("stop"),
	});

	expect(recordingControlsRegistered()).toBe(true);
	dispatchRecordingCommand("start");
	dispatchRecordingCommand("stop");
	dispatchRecordingCommand("start");
	expect(calls).toEqual(["start", "stop", "start"]);

	unregister();
	expect(recordingControlsRegistered()).toBe(false);
	dispatchRecordingCommand("start");
	expect(calls).toEqual(["start", "stop", "start"]);
});

test("re-registering replaces the previous controls and a stale cleanup is ignored", () => {
	const first: string[] = [];
	const second: string[] = [];
	const unregisterFirst = registerRecordingControls({
		start: () => first.push("start"),
		stop: () => first.push("stop"),
	});
	registerRecordingControls({
		start: () => second.push("start"),
		stop: () => second.push("stop"),
	});

	dispatchRecordingCommand("start");
	expect(first).toEqual([]);
	expect(second).toEqual(["start"]);

	// The first owner's cleanup must not clobber the newer controls.
	unregisterFirst();
	expect(recordingControlsRegistered()).toBe(true);
	dispatchRecordingCommand("stop");
	expect(second).toEqual(["start", "stop"]);
});
