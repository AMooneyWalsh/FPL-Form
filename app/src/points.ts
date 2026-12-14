import { useEffect, useState } from "react";
import type { PointsBreakdown } from "../../shared/scoring";
import type { Envelope } from "../../shared/types";
import { onReturn, type Loadable } from "./api";

/**
 * Every gameweek's points by action, GW1 to the current one. Finished weeks
 * load once; the current one refreshes. A week that fails is retried.
 */
export function usePointsBreakdowns(current: number): Loadable<PointsBreakdown[]> {
  const [state, setState] = useState<Loadable<PointsBreakdown[]>>({ status: "loading" });
  useEffect(() => {
    if (current < 1) return;
    let cancelled = false;
    const done = new Map<number, PointsBreakdown>();
    const get = async (n: number) => {
      const res = await fetch(`/api/points/${n}`);
      if (!res.ok) throw new Error(`Couldn't load gameweek ${n}.`);
      return ((await res.json()) as Envelope<PointsBreakdown>).data;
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
      setState({ status: "ready", value: [...done.values()] });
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
