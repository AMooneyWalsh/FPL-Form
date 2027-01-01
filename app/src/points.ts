import { useEffect, useState } from "react";
import type { PointsBreakdown } from "../../shared/scoring";
import type { Envelope } from "../../shared/types";
import { getJson, onReturn, type Loadable } from "./api";

export interface Breakdowns {
  weeks: PointsBreakdown[];
  /** Gameweeks that couldn't be loaded, so aren't in any total (retried in the background). */
  missing: number[];
}

/**
 * Every gameweek's points by action, GW1 to the current one. Finished weeks
 * load once; the current one refreshes. A week that fails is retried.
 */
export function usePointsBreakdowns(current: number): Loadable<Breakdowns> {
  const [state, setState] = useState<Loadable<Breakdowns>>({ status: "loading" });
  useEffect(() => {
    if (current < 1) return;
    let cancelled = false;
    const done = new Map<number, PointsBreakdown>();
    const get = async (n: number) => {
      return (await getJson<Envelope<PointsBreakdown>>(`/api/points/${n}`)).data;
    };
    const load = async (refresh: boolean) => {
      const all = Array.from({ length: current }, (_, i) => i + 1);
      const wanted = refresh ? all.filter((n) => n === current || !done.has(n)) : all;
      const results = await Promise.allSettled(wanted.map(get));
      results.forEach((r) => r.status === "fulfilled" && done.set(r.value.event, r.value));
      if (cancelled) return;
      if (done.size === 0) {
        setState((s) => (s.status === "ready" ? s : { status: "error", message: "Couldn't load the points. Try again in a minute." }));
        return;
      }
      setState({ status: "ready", value: { weeks: [...done.values()], missing: all.filter((n) => !done.has(n)) } });
    };
    load(false);
    const timer = window.setInterval(() => load(true), 120_000);
    const stopWatching = onReturn(() => load(true));
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      stopWatching();
    };
  }, [current]);
  return state;
}
