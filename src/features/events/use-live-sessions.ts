// The live-session set (which sessions are mid-turn right now) is maintained
// incrementally inside the event provider — see `global-event-context`. This
// re-export keeps the existing import path stable for callers.
export { useLiveSessions } from "./global-event-context";
