/**
 * Controlled timers for countdown and polling tests (issue #273).
 */
import FakeTimers from "@sinonjs/fake-timers";

let clock: FakeTimers.InstalledClock | undefined;

export function enableFakeTimers(nowMs: number = Date.now()): void {
  clock = FakeTimers.install({
    now: nowMs,
    toFake: ["Date", "setTimeout", "clearTimeout", "setInterval", "clearInterval"],
  });
}

export function disableFakeTimers(): void {
  clock?.uninstall();
  clock = undefined;
}

export function advanceTimers(ms: number): void {
  clock?.tick(ms);
}
