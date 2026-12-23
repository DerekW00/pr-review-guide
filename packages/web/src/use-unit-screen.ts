import {
  END_STATE_LABELS,
  isOpen,
  type CardAction,
  type Depth,
  type EndState,
  type HunkView,
  type PartKey,
  type UnitAction,
  type UnitView,
} from "@prg/core";
import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import { flushSync } from "react-dom";
import { ApiError, type Api } from "./api.js";
import { useAnnounce } from "./app.js";
import { currentHeld, goesOn, markDecision, mayMark, pickCurrent, settling } from "./current-hunk.js";
import { useHeldWords } from "./drafts.js";
import { guideHunks, type ReadingOrder } from "./guide-section.js";
import { readFocus, readFreeSpan, readRegions } from "./hunk-geometry.js";
import { stopKey } from "./layer-section.js";
import type { LiveApi } from "./live-stream.js";
import {
  canSkip,
  countUnitHunks,
  markToStatus,
  STATUS_ANNOUNCEMENT,
  hunkPlaceOf,
  takenBackText,
  type LastMarked,
  type Mark,
  type MarkedPlace,
  type UnitCounts,
} from "./marks.js";
import { byFile, hunkId, samePart } from "./parts.js";
import { hasField, labelOf, type UnsavedText } from "./unsaved-words.js";
import { useUnitAsks } from "./use-ask.js";
import { isDialogOpen, useKeys } from "./use-keys.js";

const SERVER_STOPPED = "The prg server does not answer. Start it again with prg open.";

const STILL_SAVING = "Still saving";
const BROUGHT_INTO_VIEW = "Brought hunk into view. Press again to mark.";
const BROUGHT_FOR_UNDO = "Brought hunk into view. Press again to take back its mark.";
const NOTHING_TO_TAKE_BACK = "There is no mark to take back here.";
const KEYS_PAUSED = "The text field closed. Click or press Tab to use the keys again.";
const MOVED_TO_NEXT = "Moved to the next hunk";
const MOVED_TO_END = "Moved to the end of the unit";

function pageClock(): number {
  return performance.now();
}

function isNetworkFailure(error: unknown): boolean {
  if (error instanceof ApiError) return false;
  if (error instanceof TypeError) return true;
  if (error instanceof Error) {
    return /failed to fetch|networkerror|load failed|fetch failed|econnrefused/i.test(error.message);
  }
  return false;
}

function messageOf(error: unknown): string {
  if (isNetworkFailure(error)) return SERVER_STOPPED;
  return error instanceof Error ? error.message : String(error);
}

export interface Place {
  readonly hunk: HunkView;
  readonly stopKey: string;
  readonly stopId: string;
  readonly stopTitle: string;
  readonly pr: number;
  readonly shown: boolean;
  readonly open: () => void;
}

export interface ActionError {
  readonly place: string;
  readonly message: string;
}

export interface MarkError {
  readonly message: string;
  readonly elsewhere: string;
}

export type PlaceErrors = ReadonlyMap<string, MarkError>;

export interface FailedMark {
  readonly place: Place;
  readonly error: MarkError;
}

interface Refusal {
  readonly place: string;
  readonly untilSaved: boolean;
  readonly message: string;
}

interface AutoMove {
  readonly at: number;
  readonly note: string;
}

class TextChanged extends Error {
  constructor() {
    super("Your text changed, so the question was not skipped. Your text is kept.");
  }
}

function markErrorOf(error: unknown, done: "saved" | "taken back"): MarkError {
  if (!isNetworkFailure(error)) return { message: messageOf(error), elsewhere: `Mark not ${done}` };
  const elsewhere = `No reply. The mark may be ${done}. Reload to check`;
  return { message: `${elsewhere}.`, elsewhere };
}

export function markPlace(hunk: string): string {
  return `mark:${hunk}`;
}

function without(errors: PlaceErrors, place: string): PlaceErrors {
  if (!errors.has(place)) return errors;
  const next = new Map(errors);
  next.delete(place);
  return next;
}

function flipped(keys: ReadonlySet<string>, key: string): ReadonlySet<string> {
  const next = new Set(keys);
  if (!next.delete(key)) next.add(key);
  return next;
}

function resumeTarget(view: UnitView): { stop: { pr: number; stopId: string } | null; hunk: string | null } {
  let fallbackStop: { pr: number; stopId: string } | null = null;
  let fallbackHunk: string | null = null;
  for (const layer of view.layers) {
    for (const stop of layer.stops) {
      if (!fallbackStop) fallbackStop = { pr: layer.ref.number, stopId: stop.id };
      const ordered = byFile(stop.hunks).flat();
      for (const hunk of ordered) {
        if (fallbackHunk === null) fallbackHunk = hunkId(hunk.part);
        if (hunk.status === "open") {
          return {
            stop: { pr: layer.ref.number, stopId: stop.id },
            hunk: hunkId(hunk.part),
          };
        }
      }
    }
  }
  return { stop: fallbackStop, hunk: fallbackHunk };
}

function firstHunkId(view: UnitView): string | null {
  const first = view.layers.flatMap(({ stops }) => stops.flatMap(({ hunks }) => byFile(hunks).flat()))[0];
  return first ? hunkId(first.part) : null;
}

function nextUnmarked(places: readonly Place[], afterId: string | null): Place | undefined {
  const after = places.findIndex(({ hunk }) => hunkId(hunk.part) === afterId) + 1;
  return [...places.slice(after), ...places.slice(0, after)].find(({ hunk }) => hunk.status === "open");
}

function firstUnexplained(places: readonly Place[]): Place | undefined {
  return places.find(({ hunk }) => isOpen(hunk.status));
}

export function useUnitScreen(id: string, api: Api, live: LiveApi | null = null, now: () => number = pageClock) {
  const parentAnnounce = useAnnounce();
  const [view, setView] = useState<UnitView | null>(null);
  const [openStops, setOpenStops] = useState<ReadonlySet<string>>(new Set<string>());
  const [openGuideStops, setOpenGuideStops] = useState<ReadonlySet<string>>(new Set<string>());
  const [currentHunk, setCurrentHunk] = useState<string | null>(null);
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(new Set<string>());
  const [closedCards, setClosedCards] = useState<ReadonlySet<string>>(new Set<string>());
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [depthOpen, setDepthOpen] = useState(false);
  const [editingEnded, setEditingEnded] = useState(false);
  const [lastMarked, setLastMarked] = useState<LastMarked | null>(null);
  const [takenBack, setTakenBack] = useState<string | null>(null);
  const [pendingPlace, setPendingPlace] = useState<string | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [error, setError] = useState<ActionError | null>(null);
  const [savingMark, setSavingMark] = useState<string | null>(null);
  const [markErrors, setMarkErrors] = useState<PlaceErrors>(new Map<string, MarkError>());
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [recordPage, setRecordPage] = useState<string | null>(null);
  const [order, setOrder] = useState<ReadingOrder>("rules");
  const [loadAttempt, setLoadAttempt] = useState(0);

  const announce = useCallback(
    (text: string) => {
      if (parentAnnounce) {
        parentAnnounce(text);
        return;
      }
      setAnnouncement(text);
    },
    [parentAnnounce],
  );

  const closeFormRef = useRef<HTMLFormElement | null>(null);
  const overrideFormRef = useRef<HTMLFormElement | null>(null);
  const recordSectionRef = useRef<HTMLDivElement | null>(null);
  const askButtonRef = useRef<HTMLButtonElement | null>(null);
  const endedBannerRef = useRef<HTMLDivElement | null>(null);
  const unsavedRef = useRef<HTMLElement | null>(null);
  const outlineBtnRef = useRef<HTMLButtonElement | null>(null);

  const queueRef = useRef<Promise<unknown>>(Promise.resolve());
  const seqRef = useRef(0);
  const appliedSeqRef = useRef(0);
  const mountedRef = useRef(true);
  const savingMarkRef = useRef(false);
  const cardPendingRef = useRef(false);
  const resumeAtRef = useRef<string | null>(null);
  const autoMoveRef = useRef<AutoMove | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const show = useCallback((next: UnitView) => {
    setView(next);
    if (next.guide?.state === "open") return;
    setOrder("rules");
    setOpenGuideStops(new Set<string>());
  }, []);

  const trackShown = useCallback(
    (action: Extract<UnitAction, { action: "shown" | "guide_shown" }>) => {
      const seq = ++seqRef.current;
      void api.act(id, action).then(
        (next) => {
          if (!mountedRef.current) return;
          if (seq < seqRef.current || seq < appliedSeqRef.current) return;
          appliedSeqRef.current = seq;
          show(next);
        },
        () => {},
      );
    },
    [api, id, show],
  );

  const enqueueView = useCallback(
    (
      place: string,
      request: () => Promise<UnitView>,
      refuse: (error: unknown) => void = (error) => setError({ place, message: messageOf(error) }),
    ): Promise<UnitView | null> => {
      const run = async (): Promise<UnitView | null> => {
        if (!mountedRef.current) return null;
        const seq = ++seqRef.current;
        setError((prev) => (prev?.place === place ? null : prev));
        setRecordPage(null);
        setPendingPlace(place);
        setPendingCount((count) => count + 1);
        try {
          const next = await request();
          if (!mountedRef.current) return next;
          if (seq >= appliedSeqRef.current) {
            appliedSeqRef.current = seq;
            show(next);
          }
          return next;
        } catch (err) {
          if (mountedRef.current) refuse(err);
          return null;
        } finally {
          if (mountedRef.current) {
            setPendingCount((count) => Math.max(0, count - 1));
            setPendingPlace((current) => (current === place ? null : current));
          }
        }
      };
      const chained = queueRef.current.then(run, run);
      queueRef.current = chained.then(
        () => {},
        () => {},
      );
      return chained;
    },
    [show],
  );

  useEffect(() => {
    let active = true;
    setError(null);
    setView(null);
    setEditingEnded(false);
    setLastMarked(null);
    setTakenBack(null);
    setMarkErrors(new Map<string, MarkError>());
    setRecordPage(null);

    async function load() {
      const seq = ++seqRef.current;
      setPendingCount((count) => count + 1);
      setPendingPlace("load");
      try {
        const loaded = await api.unit(id);
        if (!active || !mountedRef.current) return;
        const target = resumeTarget(loaded);
        appliedSeqRef.current = seq;
        resumeAtRef.current = target.hunk === firstHunkId(loaded) ? null : target.hunk;
        setView(loaded);
        setOpenStops(new Set(target.stop ? [stopKey(target.stop.pr, target.stop.stopId)] : []));
        setCurrentHunk(target.hunk);
        setPendingPlace(null);

        const openSeq = ++seqRef.current;
        const opening = api.act(id, { action: "opened" });
        queueRef.current = opening.then(
          () => {},
          () => {},
        );
        const opened = await opening;
        if (!active || !mountedRef.current) return;
        if (openSeq >= appliedSeqRef.current) {
          appliedSeqRef.current = openSeq;
          show(opened);
        }
        if (target.stop) {
          trackShown({ action: "shown", ...target.stop });
        }
      } catch (err) {
        if (active && mountedRef.current) {
          setError({ place: "load", message: messageOf(err) });
        }
      } finally {
        if (mountedRef.current) {
          setPendingCount((count) => Math.max(0, count - 1));
          setPendingPlace((current) => (current === "load" ? null : current));
        }
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [api, id, loadAttempt, show, trackShown]);

  useEffect(() => {
    if (!view || resumeAtRef.current === null) return;
    document.getElementById(resumeAtRef.current)?.scrollIntoView({ block: "start" });
    resumeAtRef.current = null;
  }, [view]);

  const openRuleStop = useCallback(
    (pr: number, stopId: string) => {
      const key = stopKey(pr, stopId);
      let opened = false;
      flushSync(() => {
        setOpenStops((prev) => {
          if (prev.has(key)) return prev;
          opened = true;
          const next = new Set(prev);
          next.add(key);
          return next;
        });
      });
      if (opened) trackShown({ action: "shown", pr, stopId });
    },
    [trackShown],
  );

  const openGuideStop = useCallback(
    (stopId: string) => {
      let opened = false;
      flushSync(() => {
        setOpenGuideStops((prev) => {
          if (prev.has(stopId)) return prev;
          opened = true;
          const next = new Set(prev);
          next.add(stopId);
          return next;
        });
      });
      if (opened) trackShown({ action: "guide_shown", stopId });
    },
    [trackShown],
  );

  const placesOf = useCallback(
    (
      targetView: UnitView,
      targetOrder: ReadingOrder,
      ruleStops: ReadonlySet<string>,
      guideStops: ReadonlySet<string>,
    ): Place[] => {
      if (targetOrder === "model" && targetView.guide?.state === "open") {
        return targetView.guide.stops.flatMap((stop) =>
          byFile(guideHunks(stop, targetView.layers))
            .flat()
            .map((hunk) => ({
              hunk,
              stopKey: `model:${stop.id}`,
              stopId: stop.id,
              stopTitle: stop.title,
              pr: hunk.part.pr,
              shown: guideStops.has(stop.id),
              open: () => openGuideStop(stop.id),
            })),
        );
      }
      return targetView.layers.flatMap(({ ref, stops }) =>
        stops.flatMap((stop) =>
          byFile(stop.hunks)
            .flat()
            .map((hunk) => ({
              hunk,
              stopKey: stopKey(ref.number, stop.id),
              stopId: stop.id,
              stopTitle: stop.title,
              pr: ref.number,
              shown: ruleStops.has(stopKey(ref.number, stop.id)),
              open: () => openRuleStop(ref.number, stop.id),
            })),
        ),
      );
    },
    [openGuideStop, openRuleStop],
  );

  const busy = pendingCount > 0;
  const counts: UnitCounts = view
    ? countUnitHunks(view.layers)
    : { total: 0, unmarked: 0, gaps: 0, skipped: 0, explained: 0, notApplicable: 0, openServer: 0 };
  const places = view ? placesOf(view, order, openStops, openGuideStops) : [];
  const activeHunk =
    currentHunk !== null && places.some(({ hunk }) => hunkId(hunk.part) === currentHunk)
      ? currentHunk
      : places[0]
        ? hunkId(places[0].hunk.part)
        : null;
  const activeIndex = activeHunk === null ? -1 : places.findIndex(({ hunk }) => hunkId(hunk.part) === activeHunk);
  const activePlace = activeIndex >= 0 ? places[activeIndex] : undefined;
  const locked = view !== null && view.endState !== null && !editingEnded;
  const failedElsewhere = places.flatMap((place): FailedMark[] => {
    const each = hunkId(place.hunk.part);
    const failure = each === activeHunk ? undefined : markErrors.get(markPlace(each));
    return failure ? [{ place, error: failure }] : [];
  });
  const unitIsSaving = savingMark !== null || pendingPlace === "close" || pendingPlace === "override";
  const latestRef = useRef({ activeHunk, order, openStops, openGuideStops, drawerOpen });
  latestRef.current = { activeHunk, order, openStops, openGuideStops, drawerOpen };

  const focusPlace = useCallback((place: Place) => {
    const targetId = hunkId(place.hunk.part);
    autoMoveRef.current = null;
    if (!place.shown) place.open();
    flushSync(() => setCurrentHunk(targetId));
    const target = document.getElementById(targetId);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "start" });
  }, []);

  const movedByItself = useCallback(
    (note: string) => {
      const move: AutoMove = { at: now(), note };
      autoMoveRef.current = move;
      requestAnimationFrame(() => {
        if (autoMoveRef.current === move) autoMoveRef.current = { at: now(), note };
      });
    },
    [now],
  );

  const isCovered = useCallback(() => latestRef.current.drawerOpen || isDialogOpen(), []);

  const toggleRuleStop = useCallback(
    (pr: number, stopId: string) => {
      const key = stopKey(pr, stopId);
      const willOpen = !openStops.has(key);
      const nextOpen = flipped(openStops, key);
      setOpenStops(nextOpen);
      if (willOpen) {
        trackShown({ action: "shown", pr, stopId });
        if (view) {
          const stop = view.layers.find((l) => l.ref.number === pr)?.stops.find((s) => s.id === stopId);
          const first = stop ? byFile(stop.hunks).flat()[0] : undefined;
          if (first) setCurrentHunk(hunkId(first.part));
        }
      } else if (view && activePlace && activePlace.pr === pr && activePlace.stopId === stopId) {
        const openPlace = placesOf(view, "rules", nextOpen, openGuideStops).find((p) => p.shown);
        if (openPlace) setCurrentHunk(hunkId(openPlace.hunk.part));
      }
    },
    [activePlace, openGuideStops, openStops, placesOf, trackShown, view],
  );

  const toggleGuideStop = useCallback(
    (stopId: string) => {
      const willOpen = !openGuideStops.has(stopId);
      const nextOpen = flipped(openGuideStops, stopId);
      setOpenGuideStops(nextOpen);
      if (willOpen) {
        trackShown({ action: "guide_shown", stopId });
        if (view?.guide?.state === "open") {
          const stop = view.guide.stops.find((s) => s.id === stopId);
          const first = stop ? byFile(guideHunks(stop, view.layers)).flat()[0] : undefined;
          if (first) setCurrentHunk(hunkId(first.part));
        }
      } else if (view && activePlace && activePlace.stopId === stopId) {
        const openPlace = placesOf(view, "model", openStops, nextOpen).find((p) => p.shown);
        if (openPlace) setCurrentHunk(hunkId(openPlace.hunk.part));
      }
    },
    [activePlace, openGuideStops, openStops, placesOf, trackShown, view],
  );

  const changeOrder = useCallback(
    (nextOrder: ReadingOrder) => {
      setOrder(nextOrder);
      if (nextOrder === "model" && view?.guide?.state === "open") {
        const firstStop = view.guide.stops[0];
        if (firstStop && !openGuideStops.has(firstStop.id)) {
          setOpenGuideStops((prev) => {
            const next = new Set(prev);
            next.add(firstStop.id);
            return next;
          });
          trackShown({ action: "guide_shown", stopId: firstStop.id });
        }
        const firstHunk = firstStop ? byFile(guideHunks(firstStop, view.layers)).flat()[0] : undefined;
        if (firstHunk) setCurrentHunk(hunkId(firstHunk.part));
      } else if (nextOrder === "rules" && view) {
        const openPlace = placesOf(view, "rules", openStops, openGuideStops).find((p) => p.shown);
        if (openPlace) setCurrentHunk(hunkId(openPlace.hunk.part));
      }
    },
    [openGuideStops, openStops, placesOf, trackShown, view],
  );

  useEffect(() => {
    if (!view || places.length === 0) return;
    function onScroll() {
      const next = pickCurrent({
        regions: readRegions(places.filter(({ shown }) => shown).map(({ hunk }) => hunkId(hunk.part))),
        current: activeHunk,
        free: readFreeSpan(),
        held: currentHeld(readFocus()),
      });
      if (next !== null && next !== activeHunk) setCurrentHunk(next);
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [activeHunk, places, view]);

  const saveMark = useCallback(
    async (
      placeKey: string,
      action: Extract<UnitAction, { action: "mark" | "mark_parts" }>,
      markedIds: readonly string[],
      afterId: string,
      remembered: LastMarked,
    ) => {
      const pressedOn = latestRef.current.activeHunk;
      savingMarkRef.current = true;
      setSavingMark(placeKey);
      setRefusal(null);
      setTakenBack(null);
      setMarkErrors((prev) => without(prev, placeKey));
      const next = await enqueueView(
        placeKey,
        () => api.act(id, action),
        (error) => setMarkErrors((prev) => new Map(prev).set(placeKey, markErrorOf(error, "saved"))),
      );
      savingMarkRef.current = false;
      if (!mountedRef.current) return;
      setSavingMark(null);
      setRefusal(null);
      if (!next) return;
      const latest = latestRef.current;
      const goOn = goesOn({
        pressedOn,
        now: latest.activeHunk,
        typing: readFocus().inText,
        covered: isCovered(),
      });
      const kept = goOn ? null : latest.activeHunk;
      flushSync(() => {
        setUnfolded((prev) => {
          const copy = new Set(prev);
          for (const each of markedIds) copy.delete(each);
          if (kept !== null && markedIds.includes(kept)) copy.add(kept);
          return copy;
        });
        setLastMarked(remembered);
      });
      const nextCounts = countUnitHunks(next.layers);
      const statusWord = STATUS_ANNOUNCEMENT[markToStatus(action.mark)];
      if (action.action === "mark") {
        announce(`Marked: ${statusWord}. ${nextCounts.unmarked} with no mark.`);
      } else {
        const count = markedIds.length;
        announce(
          `Marked ${count} ${count === 1 ? "hunk" : "hunks"}: ${statusWord}. ${nextCounts.unmarked} with no mark.`,
        );
      }
      if (!goOn) return;

      const guideOpen = next.guide?.state === "open";
      const nextPlaces = placesOf(
        next,
        guideOpen ? latest.order : "rules",
        latest.openStops,
        guideOpen ? latest.openGuideStops : new Set<string>(),
      );
      const target = nextUnmarked(nextPlaces, afterId);
      if (!target) {
        closeFormRef.current?.focus({ preventScroll: true });
        closeFormRef.current?.scrollIntoView({ block: "start" });
        movedByItself(MOVED_TO_END);
        return;
      }
      focusPlace(target);
      movedByItself(MOVED_TO_NEXT);
    },
    [announce, api, enqueueView, focusPlace, id, isCovered, movedByItself, placesOf],
  );

  const waitsForSave = useCallback(
    () => savingMarkRef.current || pendingPlace === "close" || pendingPlace === "override",
    [pendingPlace],
  );

  const isSettling = useCallback(() => settling(autoMoveRef.current?.at ?? null, now()), [now]);

  const refuse = useCallback(
    (place: string, message: string) => {
      setRefusal({ place, message, untilSaved: message === STILL_SAVING });
      announce(message);
    },
    [announce],
  );

  const inPlace = useCallback(
    (place: Place) =>
      place.shown &&
      mayMark({
        regions: readRegions(places.filter(({ shown }) => shown).map(({ hunk }) => hunkId(hunk.part))),
        id: hunkId(place.hunk.part),
        free: readFreeSpan(),
      }),
    [places],
  );

  const markCurrent = useCallback(
    (mark: Mark) => {
      if (!activePlace) return;
      const { hunk } = activePlace;
      const targetId = hunkId(hunk.part);
      const decision = markDecision({
        locked,
        saving: waitsForSave(),
        allowed: mark !== "skip" || canSkip(hunk.status),
        settling: isSettling(),
        inPlace: inPlace(activePlace),
      });
      switch (decision) {
        case "ignore":
          return;
        case "still_saving":
          refuse(markPlace(targetId), STILL_SAVING);
          return;
        case "just_moved":
          refuse(markPlace(targetId), autoMoveRef.current?.note ?? MOVED_TO_NEXT);
          return;
        case "bring_into_view":
          focusPlace(activePlace);
          refuse(markPlace(targetId), BROUGHT_INTO_VIEW);
          return;
        case "mark":
          break;
      }
      void saveMark(markPlace(targetId), { action: "mark", part: hunk.part, mark }, [targetId], targetId, {
        ...hunkPlaceOf(hunk),
        statusLabel: STATUS_ANNOUNCEMENT[markToStatus(mark)],
      });
    },
    [activePlace, focusPlace, inPlace, isSettling, locked, refuse, saveMark, waitsForSave],
  );

  const onMarkFile = useCallback(
    (fileKey: string, parts: readonly PartKey[], mark: Mark) => {
      const first = parts[0];
      const last = parts.at(-1);
      if (locked || !first || !last) return;
      const noteAt = activeHunk === null ? "" : markPlace(activeHunk);
      if (waitsForSave()) {
        refuse(noteAt, STILL_SAVING);
        return;
      }
      if (isSettling()) {
        refuse(noteAt, autoMoveRef.current?.note ?? MOVED_TO_NEXT);
        return;
      }
      void saveMark(
        `file:${fileKey}`,
        { action: "mark_parts", parts: [...parts], mark },
        parts.map(hunkId),
        hunkId(last),
        {
          kind: "file",
          id: hunkId(first),
          path: first.path,
          parts,
          statusLabel: STATUS_ANNOUNCEMENT[markToStatus(mark)],
        },
      );
    },
    [activeHunk, isSettling, locked, refuse, saveMark, waitsForSave],
  );

  const jumpToHunk = useCallback(
    (targetId: string) => {
      const place = places.find(({ hunk }) => hunkId(hunk.part) === targetId);
      if (!place) return;
      flushSync(() => setUnfolded((prev) => (prev.has(targetId) ? prev : new Set(prev).add(targetId))));
      focusPlace(place);
    },
    [focusPlace, places],
  );

  const jumpToHunkRef = useRef(jumpToHunk);
  jumpToHunkRef.current = jumpToHunk;

  const takeBack = useCallback(
    async (marked: MarkedPlace) => {
      const placeKey = markPlace(marked.id);
      const pressedOn = latestRef.current.activeHunk;
      savingMarkRef.current = true;
      setSavingMark(placeKey);
      setRefusal(null);
      setTakenBack(null);
      setMarkErrors((prev) => without(prev, placeKey));
      const next = await enqueueView(
        placeKey,
        () => api.act(id, { action: "withdraw", parts: [...marked.parts] }),
        (failure) => setMarkErrors((prev) => new Map(prev).set(placeKey, markErrorOf(failure, "taken back"))),
      );
      savingMarkRef.current = false;
      if (!mountedRef.current) return;
      setSavingMark(null);
      setRefusal(null);
      if (!next) return;
      const text = takenBackText(marked, next.layers);
      flushSync(() => {
        setLastMarked(null);
        setTakenBack(text);
      });
      announce(text);
      const now = latestRef.current.activeHunk;
      if (!goesOn({ pressedOn, now, typing: readFocus().inText, covered: isCovered() })) return;
      jumpToHunkRef.current(marked.id);
    },
    [announce, api, enqueueView, id, isCovered],
  );

  const mayTakeBack = useCallback(() => {
    if (locked) return false;
    if (!waitsForSave()) return true;
    refuse(activeHunk === null ? "" : markPlace(activeHunk), STILL_SAVING);
    return false;
  }, [activeHunk, locked, refuse, waitsForSave]);

  const takeBackCurrent = useCallback(() => {
    if (!activePlace || !mayTakeBack()) return;
    const { hunk } = activePlace;
    const place = markPlace(hunkId(hunk.part));
    if (hunk.status === "open") {
      refuse(place, NOTHING_TO_TAKE_BACK);
      return;
    }
    if (!inPlace(activePlace)) {
      focusPlace(activePlace);
      refuse(place, BROUGHT_FOR_UNDO);
      return;
    }
    void takeBack(hunkPlaceOf(hunk));
  }, [activePlace, focusPlace, inPlace, mayTakeBack, refuse, takeBack]);

  const undoLastMark = useCallback(() => {
    if (!lastMarked) {
      takeBackCurrent();
      return;
    }
    if (mayTakeBack()) void takeBack(lastMarked);
  }, [lastMarked, mayTakeBack, takeBack, takeBackCurrent]);

  const goBackToLastMarked = useCallback(() => {
    if (!lastMarked) return;
    jumpToHunk(lastMarked.id);
    setLastMarked(null);
  }, [jumpToHunk, lastMarked]);

  const onCardAction = useCallback(
    async (action: CardAction, place = "card", stillAgreed: () => boolean = () => true): Promise<boolean> => {
      if (cardPendingRef.current) return false;
      cardPendingRef.current = true;
      const next = await enqueueView(
        place,
        async () => {
          if (!stillAgreed()) throw new TextChanged();
          return api.cardAct(id, action);
        },
        (failure) => {
          setError({ place, message: messageOf(failure) });
          if (failure instanceof TextChanged) announce(failure.message);
        },
      );
      cardPendingRef.current = false;
      if (!next) return false;
      if (!mountedRef.current) return true;
      if (action.action === "open_card") {
        setClosedCards((prev) => {
          if (!prev.has(action.card)) return prev;
          const copy = new Set(prev);
          copy.delete(action.card);
          return copy;
        });
      }
      const outcome = next.cards?.open?.outcome;
      if (outcome) announce(outcome);
      return true;
    },
    [announce, api, enqueueView, id],
  );

  const onOverride = useCallback(
    async (depth: Depth, reason: string): Promise<boolean> => {
      if (busy) return false;
      setRefusal(null);
      const next = await enqueueView("override", () => api.act(id, { action: "override", depth, reason }));
      if (!next) return false;
      if (mountedRef.current) announce(`Depth changed to ${depth}.`);
      return true;
    },
    [announce, api, busy, enqueueView, id],
  );

  const onClose = useCallback(
    async (endState: EndState): Promise<boolean> => {
      if (busy) return false;
      setRefusal(null);
      const next = await enqueueView("close", () => api.act(id, { action: "close", endState }));
      if (!next) return false;
      if (!mountedRef.current) return true;
      flushSync(() => setEditingEnded(false));
      if (!isCovered()) {
        endedBannerRef.current?.focus({ preventScroll: true });
        endedBannerRef.current?.scrollIntoView({ block: "start" });
      }
      announce(`Ended as: ${END_STATE_LABELS[endState]}.`);
      return true;
    },
    [announce, api, busy, enqueueView, id, isCovered],
  );

  const onRefresh = useCallback(async () => {
    let caught: string | null = null;
    const next = await enqueueView("refresh", async () => {
      try {
        return await api.act(id, { action: "refresh" });
      } catch (err) {
        caught = messageOf(err);
        throw err;
      }
    });
    if (!next && caught !== null) throw new Error(caught);
  }, [api, enqueueView, id]);

  const asks = useUnitAsks({
    unitRef: view?.id ?? id,
    model: view?.model,
    api: live,
    onAnnounce: announce,
  });

  const heldWords = useHeldWords(view?.id ?? id);
  const canAsk = view?.model !== undefined && live !== null;
  const unsaved = view
    ? heldWords
        .filter(({ name }) => !hasField(name, { view, locked, canAsk }))
        .map(({ key, name, words, clear }): UnsavedText => {
          const [kind, , subject] = name;
          return {
            key,
            label: labelOf(name, view),
            words,
            discard: kind === "ask" ? () => asks.discardQuestion(String(subject)) : clear,
          };
        })
    : [];

  const openAsk = useCallback(() => {
    if (!view?.model || !live || !activePlace) return;
    if (!activePlace.shown) activePlace.open();
    asks.openAndFocus(activePlace.hunk.part);
  }, [activePlace, asks, live, view?.model]);

  const closeAsk = useCallback(
    (part: PartKey) => {
      flushSync(() => {
        setCurrentHunk(hunkId(part));
        asks.setOpen(part, false);
      });
      askButtonRef.current?.focus();
    },
    [asks],
  );

  const onShowRecord = useCallback(() => {
    if (busy) return;
    const run = async () => {
      setError((prev) => (prev?.place === "record" ? null : prev));
      setPendingPlace("record");
      setPendingCount((count) => count + 1);
      try {
        const text = await api.recordPage(id);
        if (mountedRef.current) setRecordPage(text);
      } catch (err) {
        if (mountedRef.current) setError({ place: "record", message: messageOf(err) });
      } finally {
        if (mountedRef.current) {
          setPendingCount((count) => Math.max(0, count - 1));
          setPendingPlace((current) => (current === "record" ? null : current));
        }
      }
    };
    const chained = queueRef.current.then(run, run);
    queueRef.current = chained.then(
      () => {},
      () => {},
    );
  }, [api, busy, id]);

  const toggleCurrentCard = useCallback(() => {
    if (!activePlace || !view?.cards?.open) return;
    const card = view.cards.open;
    if (!samePart(card.part, activePlace.hunk.part)) return;
    if (card.full) {
      if (!activePlace.shown) activePlace.open();
      setClosedCards((prev) => flipped(prev, card.card));
      return;
    }
    if (card.meeting !== 1 && card.state === "open") return;
    if (!activePlace.shown) activePlace.open();
    setClosedCards((prev) => {
      if (!prev.has(card.card)) return prev;
      const next = new Set(prev);
      next.delete(card.card);
      return next;
    });
    void onCardAction({ action: "open_card", card: card.card }, "card");
  }, [activePlace, onCardAction, view?.cards?.open]);

  const jumpNextOpen = useCallback(
    (event?: MouseEvent) => {
      event?.preventDefault();
      const next = nextUnmarked(places, activeHunk);
      setDrawerOpen(false);
      if (next) focusPlace(next);
    },
    [activeHunk, focusPlace, places],
  );

  const jumpPrev = useCallback(() => {
    const prev = activeIndex > 0 ? places[activeIndex - 1] : undefined;
    if (prev) focusPlace(prev);
  }, [activeIndex, focusPlace, places]);

  const jumpNext = useCallback(() => {
    const next = places[activeIndex + 1];
    if (next) focusPlace(next);
  }, [activeIndex, focusPlace, places]);

  const jumpFirstUnexplained = useCallback(() => {
    const target = firstUnexplained(places);
    if (target) focusPlace(target);
  }, [focusPlace, places]);

  const jumpToEnd = useCallback(
    (event?: MouseEvent) => {
      event?.preventDefault();
      if (view?.endState !== null && !editingEnded) {
        flushSync(() => setEditingEnded(true));
      }
      closeFormRef.current?.focus({ preventScroll: true });
      closeFormRef.current?.scrollIntoView({ block: "start" });
      setDrawerOpen(false);
    },
    [editingEnded, view?.endState],
  );

  const jumpToDepth = useCallback(
    (event?: MouseEvent) => {
      event?.preventDefault();
      flushSync(() => {
        if (view?.endState !== null && !editingEnded) setEditingEnded(true);
        setDepthOpen(true);
      });
      overrideFormRef.current?.focus({ preventScroll: true });
      overrideFormRef.current?.scrollIntoView({ block: "start" });
      setDrawerOpen(false);
    },
    [editingEnded, view?.endState],
  );

  const jumpToRecord = useCallback(
    (event?: MouseEvent) => {
      event?.preventDefault();
      onShowRecord();
      recordSectionRef.current?.focus({ preventScroll: true });
      recordSectionRef.current?.scrollIntoView({ block: "start" });
      setDrawerOpen(false);
    },
    [onShowRecord],
  );

  useKeys(
    {
      j: jumpNext,
      k: jumpPrev,
      n: () => {
        const next = nextUnmarked(places, activeHunk);
        if (next) focusPlace(next);
      },
      "1": () => markCurrent("explained"),
      "2": () => markCurrent("gap"),
      "3": () => markCurrent("skip"),
      "4": () => markCurrent("not_applicable"),
      u: undoLastMark,
      o: toggleCurrentCard,
      a: openAsk,
    },
    view !== null && !drawerOpen,
    () => refuse(activeHunk === null ? "" : markPlace(activeHunk), KEYS_PAUSED),
  );

  const closeDrawer = useCallback(() => {
    setDrawerOpen(false);
    outlineBtnRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!drawerOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape" || isDialogOpen()) return;
      event.preventDefault();
      closeDrawer();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [closeDrawer, drawerOpen]);

  const toggleFold = useCallback((part: PartKey) => {
    setUnfolded((prev) => flipped(prev, hunkId(part)));
  }, []);

  const toggleCardFull = useCallback((cardId: string) => {
    setClosedCards((prev) => flipped(prev, cardId));
  }, []);

  const selectHunk = useCallback((part: PartKey) => {
    autoMoveRef.current = null;
    setCurrentHunk(hunkId(part));
  }, []);

  const selectFromRail = useCallback(
    (place: Place) => {
      focusPlace(place);
      setDrawerOpen(false);
    },
    [focusPlace],
  );

  return {
    view,
    counts,
    places,
    activeHunk,
    activeIndex,
    activePlace,
    openStops,
    openGuideStops,
    unfolded,
    closedCards,
    drawerOpen,
    setDrawerOpen,
    closeDrawer,
    depthOpen,
    setDepthOpen,
    editingEnded,
    toggleEditingEnded: () => setEditingEnded((prev) => !prev),
    lastMarked,
    takenBack,
    undoLastMark,
    takeBackCurrent,
    goBackToLastMarked,
    busy,
    pendingPlace,
    error,
    dismissError: () => setError(null),
    savingMark,
    markErrors,
    markHint:
      activeHunk !== null && refusal?.place === markPlace(activeHunk) && (unitIsSaving || !refusal.untilSaved)
        ? refusal.message
        : null,
    failedElsewhere,
    dismissMarkError: (place: string) => setMarkErrors((prev) => without(prev, place)),
    jumpToHunk,
    announcement,
    announce,
    recordPage,
    order,
    asks,
    closeAsk,
    askButtonRef,
    onRefresh,
    changeOrder,
    retryLoad: () => setLoadAttempt((count) => count + 1),
    toggleRuleStop,
    toggleGuideStop,
    selectHunk,
    selectFromRail,
    toggleFold,
    toggleCardFull,
    markCurrent,
    unsaved,
    unsavedRef,
    jumpToUnsaved: () => {
      unsavedRef.current?.focus({ preventScroll: true });
      unsavedRef.current?.scrollIntoView({ block: "start" });
    },
    onMarkFile,
    onCardAction,
    onOverride,
    onClose,
    onShowRecord,
    jumpNextOpen,
    jumpPrev,
    jumpNext,
    jumpFirstUnexplained,
    jumpToEnd,
    jumpToDepth,
    jumpToRecord,
    closeFormRef,
    overrideFormRef,
    recordSectionRef,
    endedBannerRef,
    outlineBtnRef,
  };
}

export type UnitScreenState = ReturnType<typeof useUnitScreen>;
