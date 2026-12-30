import {
  END_STATE_LABELS,
  isOpen,
  sectionLines,
  type CardAction,
  type CiteView,
  type Depth,
  type EndState,
  type GuideStopView,
  type HunkView,
  type PartKey,
  type ReadingTimeRequest,
  type ReadingView,
  type UnitAction,
  type UnitView,
} from "@prg/core";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import { flushSync } from "react-dom";
import { ApiError, type Api } from "./api.js";
import { useAnnounce } from "./app.js";
import { currentHeld, goesOn, markDecision, mayMark, pickCurrent, settling } from "./current-hunk.js";
import { useHeldWords } from "./drafts.js";
import {
  BACK_ID,
  backText,
  countUnmarked,
  endText,
  guideHunks,
  isMarked,
  isShown,
  leftText,
  NO_SECTIONS,
  onlySectionOf,
  openGuideOf,
  partsOf,
  sameGuide,
  sectionEndId,
  sectionId,
  sectionTextId,
  withGroup,
  withoutStop,
  withStop,
  type GuidePart,
  type OpenGuide,
  type OpenSections,
  type ReadingOrder,
} from "./guide-parts.js";
import { readFocus, readFreeSpan, scrollToLine, readIdOnLine, readIdsNotPassed, readRegion, readRegions, readSpan } from "./hunk-geometry.js";
import { stopKey } from "./layer-section.js";
import type { LiveApi } from "./live-stream.js";
import {
  canSkip,
  countUnitHunks,
  hunkAtLine,
  markToStatus,
  STATUS_ANNOUNCEMENT,
  hunkPlaceOf,
  takenBackText,
  type LastMarked,
  type Mark,
  type MarkedPlace,
  type UnitCounts,
} from "./marks.js";
import { isFolded, type Folds } from "./folds.js";
import { byFile, hunkId, samePart } from "./parts.js";
import { READING_PLACE } from "./reading-time.js";
import { hasField, labelOf, type UnsavedText } from "./unsaved-words.js";
import { useUnitAsks } from "./use-ask.js";
import { isDialogOpen, useKeys } from "./use-keys.js";
import { useSteadyFolds } from "./use-steady-folds.js";
import { useReadingClock } from "./use-reading-clock.js";

const SERVER_STOPPED = "The prg server does not answer. Start it again with prg open.";

const STILL_SAVING = "Still saving";
const BROUGHT_INTO_VIEW = "Brought hunk into view. Press again to mark.";
const CODE_WAS_FOLDED = "This code was hidden. It shows now. Press again to mark.";
const BROUGHT_FOR_UNDO = "Brought hunk into view. Press again to take back its mark.";
const NOTHING_TO_TAKE_BACK = "There is no mark to take back here.";
const KEYS_PAUSED = "The text field closed. Click or press Tab to use the keys again.";
const MOVED_TO_NEXT = "Moved to the next hunk";
const MOVED_TO_LEFT = "Moved to where you left";
const MOVED_TO_END = "Moved to the end of the unit";
const GUIDE_CAME = "The guide is here now";
const SECTION_MARKED = "This section is marked. Go back to a hunk to change its mark.";
const AT_CLOSE_FORM = "This hunk has a mark. Click the hunk to change it.";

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

export function sectionPlace(stopId: string): string {
  return `section:${stopId}`;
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

interface BackAt {
  readonly hunk: string;
  readonly text: string;
  readonly resumed: boolean;
  readonly atTop: boolean;
}

interface Landing {
  readonly hunk: string;
  readonly section: string | null;
}

function startsSection(places: readonly Place[], place: Place): boolean {
  return places.find(({ stopKey: key }) => key === place.stopKey) === place;
}

function scrollToLanding({ hunk, section }: Landing): HTMLElement | null {
  const code = document.getElementById(hunk);
  const head = section === null ? null : document.getElementById(section);
  head?.scrollIntoView({ block: "start" });
  if (head && mayMark({ regions: readRegions([hunk]), id: hunk, free: readFreeSpan() })) return head;
  const back = code?.closest(".hunk-wrap")?.querySelector(`#${BACK_ID}`);
  (back ?? code)?.scrollIntoView({ block: "start" });
  return code;
}

interface KeptPlace {
  readonly id: string;
  readonly top: number | null;
}

function placeToKeep(id: string | null, atEnd: boolean): KeptPlace | null {
  if (id === null || (window.scrollY === 0 && !atEnd && !currentHeld(readFocus()))) return null;
  const span = readRegion(id)?.span ?? null;
  const inView = span !== null && span.top < window.innerHeight && span.bottom > 0;
  return { id, top: inView ? span.top : null };
}

function nextUnmarked(places: readonly Place[], afterId: string | null): Place | undefined {
  const after = places.findIndex(({ hunk }) => hunkId(hunk.part) === afterId) + 1;
  return [...places.slice(after), ...places.slice(0, after)].find(({ hunk }) => hunk.status === "open");
}

function whereLeft(places: readonly Place[], stopId: string | undefined): Place | undefined {
  const inSection = places.filter((place) => place.stopId === stopId);
  return inSection.find(({ hunk }) => hunk.status === "open") ?? inSection[0];
}

function withReading({ reading: _before, ...view }: UnitView, reading: ReadingView | null): UnitView {
  return reading ? { ...view, reading } : view;
}

function firstUnexplained(places: readonly Place[]): Place | undefined {
  return places.find(({ hunk }) => isOpen(hunk.status));
}

export function useUnitScreen(id: string, api: Api, live: LiveApi | null = null, now: () => number = pageClock) {
  const parentAnnounce = useAnnounce();
  const [view, setView] = useState<UnitView | null>(null);
  const [openStops, setOpenStops] = useState<ReadonlySet<string>>(new Set<string>());
  const [sections, setSections] = useState<OpenSections>(NO_SECTIONS);
  const [stopOnLine, setStopOnLine] = useState<string | null>(null);
  const [textsOnPage, setTextsOnPage] = useState<readonly string[]>([]);
  const [cited, setCited] = useState<CiteView | null>(null);
  const [currentHunk, setCurrent] = useState<string | null>(null);
  const [endAt, setEndAt] = useState<string | null>(null);
  const [back, setBack] = useState<BackAt | null>(null);
  const [folds, setFolds] = useState<Folds>(new Map<string, boolean>());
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
  const [chosenOrder, setChosenOrder] = useState<ReadingOrder>("model");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [readingChanges, setReadingChanges] = useState(false);
  const [timeNotSaved, setTimeNotSaved] = useState(false);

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

  const setCurrentHunk = useCallback((hunk: string | null) => {
    setCurrent(hunk);
    setEndAt(null);
  }, []);

  const closeFormRef = useRef<HTMLFormElement | null>(null);
  const overrideFormRef = useRef<HTMLFormElement | null>(null);
  const recordSectionRef = useRef<HTMLDivElement | null>(null);
  const askButtonRef = useRef<HTMLButtonElement | null>(null);
  const endedBannerRef = useRef<HTMLDivElement | null>(null);
  const unsavedRef = useRef<HTMLElement | null>(null);
  const outlineBtnRef = useRef<HTMLButtonElement | null>(null);
  const headerRef = useRef<HTMLElement | null>(null);

  const queueRef = useRef<Promise<unknown>>(Promise.resolve());
  const seqRef = useRef(0);
  const appliedSeqRef = useRef(0);
  const mutationSeqRef = useRef(0);
  const appliedMutationSeqRef = useRef(0);
  const inFlightMutationsRef = useRef(0);
  const mountedRef = useRef(true);
  const savingMarkRef = useRef(false);
  const cardPendingRef = useRef(false);
  const resumeAtRef = useRef<Landing | null>(null);
  const autoMoveRef = useRef<AutoMove | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const guideRef = useRef<OpenGuide | null>(null);
  const keptPlaceRef = useRef<KeptPlace | null>(null);
  const guideCameRef = useRef<(guide: OpenGuide, view: UnitView) => void>(() => {});

  const show = useCallback((next: UnitView) => {
    const guide = openGuideOf(next);
    if (guide && !sameGuide(guide, guideRef.current)) guideCameRef.current(guide, next);
    guideRef.current = guide;
    setView(next);
  }, []);

  const trackShown = useCallback(
    (action: Extract<UnitAction, { action: "shown" | "guide_shown" }>) => {
      const seq = ++seqRef.current;
      const mutBefore = mutationSeqRef.current;
      const hadInFlight = inFlightMutationsRef.current > 0;
      void api.act(id, action).then(
        (next) => {
          if (!mountedRef.current) return;
          if (
            hadInFlight ||
            inFlightMutationsRef.current > 0 ||
            mutationSeqRef.current !== mutBefore ||
            seq < appliedSeqRef.current
          ) {
            return;
          }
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
        const mutSeq = ++mutationSeqRef.current;
        inFlightMutationsRef.current++;
        setError((prev) => (prev?.place === place ? null : prev));
        setRecordPage(null);
        setPendingPlace(place);
        setPendingCount((count) => count + 1);
        try {
          const next = await request();
          if (!mountedRef.current) return next;
          if (mutSeq >= appliedMutationSeqRef.current) {
            appliedMutationSeqRef.current = mutSeq;
            appliedSeqRef.current = Math.max(appliedSeqRef.current, seq);
            show(next);
          }
          return next;
        } catch (err) {
          if (mountedRef.current) refuse(err);
          return null;
        } finally {
          inFlightMutationsRef.current = Math.max(0, inFlightMutationsRef.current - 1);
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

  const openGuideStop = useCallback((stop: GuideStopView) => {
    flushSync(() => setSections((prev) => (isShown(prev, stop) ? prev : withStop(prev, stop))));
  }, []);

  const placesOf = useCallback(
    (
      targetView: UnitView,
      targetOrder: ReadingOrder,
      ruleStops: ReadonlySet<string>,
      openSections: OpenSections,
    ): Place[] => {
      const guide = targetOrder === "model" ? openGuideOf(targetView) : null;
      if (guide) {
        return partsOf(guide).flatMap(({ stop }) =>
          byFile(guideHunks(stop, targetView.layers))
            .flat()
            .map((hunk) => ({
              hunk,
              stopKey: `model:${stop.id}`,
              stopId: stop.id,
              stopTitle: stop.title,
              pr: hunk.part.pr,
              shown: isShown(openSections, stop),
              open: () => openGuideStop(stop),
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

  useEffect(() => {
    let active = true;
    setError(null);
    setView(null);
    setEditingEnded(false);
    setLastMarked(null);
    setTakenBack(null);
    setBack(null);
    setMarkErrors(new Map<string, MarkError>());
    setRecordPage(null);
    setTimeNotSaved(false);

    async function load() {
      const seq = ++seqRef.current;
      setPendingCount((count) => count + 1);
      setPendingPlace("load");
      try {
        const loaded = await api.unit(id);
        if (!active || !mountedRef.current) return;
        const guide = openGuideOf(loaded);
        const inOrder = placesOf(loaded, "model", new Set<string>(), NO_SECTIONS);
        const resume = (guide && loaded.reading?.resume) ?? null;
        const left = whereLeft(inOrder, resume?.stopId);
        const target = left ?? inOrder.find(({ hunk }) => hunk.status === "open") ?? inOrder[0];
        appliedSeqRef.current = seq;
        guideRef.current = guide;
        const targetId = target ? hunkId(target.hunk.part) : null;
        resumeAtRef.current =
          target && targetId !== null && target !== inOrder[0]
            ? { hunk: targetId, section: guide && startsSection(inOrder, target) ? sectionId(target.stopId) : null }
            : null;
        const resumed = resume !== null && left !== undefined;
        const text = () => {
          if (!guide || targetId === null) return null;
          if (resumed) return leftText(partsOf(guide), guide, resume);
          return loaded.endState === null ? backText(partsOf(guide), loaded.layers, targetId) : null;
        };
        const said = text();
        setBack(
          said !== null && targetId !== null
            ? { hunk: targetId, text: said, resumed, atTop: target === inOrder[0] }
            : null,
        );
        setView(loaded);
        setOpenStops(new Set(target && !guide ? [target.stopKey] : []));
        setSections(guide ? onlySectionOf(guide, targetId) : NO_SECTIONS);
        setCurrentHunk(targetId);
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
        if (target && !guide) trackShown({ action: "shown", pr: target.pr, stopId: target.stopId });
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
  }, [api, id, loadAttempt, placesOf, setCurrentHunk, show, trackShown]);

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

  useEffect(() => {
    if (!view || resumeAtRef.current === null) return;
    scrollToLanding(resumeAtRef.current);
    resumeAtRef.current = null;
    movedByItself(MOVED_TO_LEFT);
  }, [movedByItself, view]);

  useEffect(() => {
    if (back !== null) announce(back.text);
  }, [announce, back]);

  const busy = pendingCount > 0;
  const counts: UnitCounts = view
    ? countUnitHunks(view.layers)
    : { total: 0, unmarked: 0, gaps: 0, skipped: 0, explained: 0, notApplicable: 0, openServer: 0 };
  const guide = openGuideOf(view);
  const order: ReadingOrder = guide ? chosenOrder : "rules";
  const places = view ? placesOf(view, order, openStops, sections) : [];
  const currentIndex = places.findIndex(({ hunk }) => hunkId(hunk.part) === currentHunk);
  const firstIndex = Math.max(0, order === "model" ? places.findIndex(({ shown }) => shown) : 0);
  const cursor = currentIndex >= 0 ? currentIndex : firstIndex;
  const cursorPlace = places[cursor];
  const activePlace = order === "model" && !cursorPlace?.shown ? undefined : cursorPlace;
  const activeIndex = activePlace ? cursor : -1;
  const activeHunk = activePlace ? hunkId(activePlace.hunk.part) : null;
  const locked = view !== null && view.endState !== null && !editingEnded;
  const failedElsewhere = places.flatMap((place): FailedMark[] => {
    const each = hunkId(place.hunk.part);
    const failure = each === activeHunk ? undefined : markErrors.get(markPlace(each));
    return failure ? [{ place, error: failure }] : [];
  });
  const unitIsSaving = savingMark !== null || pendingPlace === "close" || pendingPlace === "override";
  const guideParts = guide && order === "model" ? partsOf(guide) : [];
  const endPart =
    view && endAt !== null && activePlace?.stopId === endAt
      ? (guideParts.find((part) => part.stop.id === endAt && isMarked(part, view.layers)) ?? null)
      : null;
  const atEnd = endPart !== null;
  const latestRef = useRef({ view, activeHunk, atEnd, chosenOrder, openStops, sections, drawerOpen });
  latestRef.current = { view, activeHunk, atEnd, chosenOrder, openStops, sections, drawerOpen };
  const readPart =
    guideParts.find(({ stop }) => stop.id === stopOnLine) ??
    guideParts.find(({ stop }) => stop.id === activePlace?.stopId) ??
    null;
  const notePart = readPart && !textsOnPage.includes(sectionTextId(readPart.stop.id)) ? readPart : null;

  const focusPlace = useCallback((place: Place) => {
    const targetId = hunkId(place.hunk.part);
    autoMoveRef.current = null;
    if (!place.shown) place.open();
    flushSync(() => setCurrentHunk(targetId));
    const target = document.getElementById(targetId);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "start" });
  }, [setCurrentHunk]);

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
        const openPlace = placesOf(view, "rules", nextOpen, sections).find((p) => p.shown);
        if (openPlace) setCurrentHunk(hunkId(openPlace.hunk.part));
      }
    },
    [activePlace, openStops, placesOf, sections, setCurrentHunk, trackShown, view],
  );

  const goToShown = useCallback(
    (nextSections: OpenSections) => {
      if (!view) return;
      const shown = placesOf(view, "model", openStops, nextSections).filter((place) => place.shown);
      if (shown.some(({ hunk }) => hunkId(hunk.part) === activeHunk)) return;
      const first = shown[0];
      if (first) setCurrentHunk(hunkId(first.hunk.part));
    },
    [activeHunk, openStops, placesOf, setCurrentHunk, view],
  );

  const toggleGuideStop = useCallback(
    (stop: GuideStopView) => {
      if (isShown(sections, stop)) {
        const next = withoutStop(sections, stop);
        setSections(next);
        goToShown(next);
        return;
      }
      setSections(withStop(sections, stop));
      const first = places.find(({ stopId }) => stopId === stop.id);
      if (first) setCurrentHunk(hunkId(first.hunk.part));
    },
    [goToShown, places, sections, setCurrentHunk],
  );

  const toggleSupporting = useCallback(() => {
    if (!guide) return;
    const next = withGroup(sections, !sections.supporting);
    setSections(next);
    goToShown(next);
  }, [goToShown, guide, sections]);

  const changeOrder = useCallback(
    (nextOrder: ReadingOrder) => {
      setChosenOrder(nextOrder);
      setEndAt(null);
      if (!view) return;
      const same = placesOf(view, nextOrder, openStops, sections).find(({ hunk }) => hunkId(hunk.part) === currentHunk);
      if (same && !same.shown) same.open();
    },
    [currentHunk, openStops, placesOf, sections, view],
  );

  const goToSection = useCallback((stopId: string) => {
    const first = places.find((place) => place.stopId === stopId);
    autoMoveRef.current = null;
    if (first && !first.shown) first.open();
    flushSync(() => {
      setStopOnLine(null);
      if (first) setCurrentHunk(hunkId(first.hunk.part));
      setDrawerOpen(false);
    });
    const target = document.getElementById(sectionId(stopId));
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "start" });
  }, [places, setCurrentHunk]);

  const startFromTop = useCallback(() => {
    const [first] = places;
    if (!guide || !first) return;
    const firstId = hunkId(first.hunk.part);
    autoMoveRef.current = null;
    flushSync(() => {
      setSections(onlySectionOf(guide, firstId));
      setStopOnLine(null);
      setCurrentHunk(firstId);
      setBack(null);
    });
    document.getElementById(sectionId(first.stopId))?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [guide, places, setCurrentHunk]);

  const goToNextSection = useCallback(
    ({ stop: from }: GuidePart, { stop: to }: GuidePart) => {
      const inSection = places.filter(({ stopId }) => stopId === to.id);
      const target = inSection.find(({ hunk }) => hunk.status === "open") ?? inSection[0];
      if (!target) return;
      const targetId = hunkId(target.hunk.part);
      autoMoveRef.current = null;
      flushSync(() => {
        setSections((prev) => withStop(withoutStop(prev, from), to));
        setStopOnLine(null);
        setCurrentHunk(targetId);
      });
      const section = startsSection(places, target) ? sectionId(to.id) : null;
      scrollToLanding({ hunk: targetId, section })?.focus({ preventScroll: true });
    },
    [places, setCurrentHunk],
  );

  const goToSectionEnd = useCallback(
    (stop: GuideStopView, afterId: string) => {
      openGuideStop(stop);
      flushSync(() => {
        setCurrentHunk(afterId);
        setEndAt(stop.id);
      });
      const end = document.getElementById(sectionEndId(stop.id));
      end?.focus({ preventScroll: true });
      end?.scrollIntoView({ block: "start" });
      movedByItself(SECTION_MARKED);
    },
    [movedByItself, openGuideStop, setCurrentHunk],
  );

  guideCameRef.current = (came, next) => {
    const kept = placeToKeep(activeHunk, atEnd);
    const inOrder = placesOf(next, chosenOrder, openStops, NO_SECTIONS);
    const target =
      inOrder.find(({ hunk }) => (kept ? hunkId(hunk.part) === kept.id : hunk.status === "open")) ?? inOrder[0];
    keptPlaceRef.current = kept;
    const targetId = target ? hunkId(target.hunk.part) : null;
    setSections(onlySectionOf(came, targetId));
    setStopOnLine(null);
    setBack(null);
    if (targetId !== null) setCurrentHunk(targetId);
    if (atEnd && target) setEndAt(target.stopId);
    movedByItself(GUIDE_CAME);
  };

  useLayoutEffect(() => {
    const kept = keptPlaceRef.current;
    keptPlaceRef.current = null;
    const now = kept && readRegion(kept.id)?.span;
    if (now && kept.top !== null && now.top !== kept.top) window.scrollBy(0, now.top - kept.top);
  }, [view]);

  const onReading = useCallback((reading: ReadingView | null) => {
    setTimeNotSaved(false);
    const { view: before, activeHunk: current, atEnd: isAtEnd } = latestRef.current;
    if (!before || JSON.stringify(before.reading ?? null) === JSON.stringify(reading)) return;
    keptPlaceRef.current = placeToKeep(current, isAtEnd);
    flushSync(() => setView((prev) => prev && withReading(prev, reading)));
  }, []);

  const stopReadingClock = useReadingClock({
    id,
    api,
    isOn: guideParts.length > 0 && view?.reading !== undefined && !view.reading.unreadable && !readingChanges,
    parts: guideParts,
    sections,
    linesOf: ({ stop }) => (view ? sectionLines(view, stop.hunks) : 0),
    hidesCode: ({ stop }) =>
      view !== null && guideHunks(stop, view.layers).some((hunk) => hunk.status === "open" && isFolded(folds, hunk)),
    now,
    isCovered,
    onAnswer: onReading,
    onFailure: () => setTimeNotSaved(true),
  });

  const changeReadingTime = useCallback(
    async (request: ReadingTimeRequest, place = READING_PLACE): Promise<boolean> => {
      if (busy) return false;
      const failures: unknown[] = [];
      setReadingChanges(true);
      const next = await enqueueView(place, async () => {
        await stopReadingClock();
        await api.readingTime(request).catch((failure: unknown) => failures.push(failure));
        return api.unit(id);
      });
      if (!mountedRef.current) return false;
      const [failure] = failures;
      flushSync(() => {
        setReadingChanges(false);
        if (failure !== undefined) setError({ place, message: messageOf(failure) });
        if (next && !next.reading?.resume) setBack((prev) => (prev?.resumed ? null : prev));
      });
      if (failure !== undefined || !next) return false;
      if (document.activeElement === document.body) headerRef.current?.focus({ preventScroll: true });
      if ("delete" in request) announce("The reading times are deleted.");
      else announce(request.on ? "Reading time is on." : "Reading time is off.");
      return true;
    },
    [announce, api, busy, enqueueView, id, stopReadingClock],
  );

  const reachedStop = order === "model" && activePlace?.shown ? activePlace.stopId : null;
  const recordedRef = useRef<{ guide: OpenGuide | null; stops: Set<string> }>({ guide: null, stops: new Set() });
  useEffect(() => {
    if (busy || reachedStop === null) return;
    if (!sameGuide(recordedRef.current.guide, guide)) recordedRef.current = { guide, stops: new Set() };
    if (recordedRef.current.stops.has(reachedStop)) return;
    recordedRef.current.stops.add(reachedStop);
    trackShown({ action: "guide_shown", stopId: reachedStop });
  }, [busy, guide, reachedStop, trackShown]);

  const shownIds = places.filter(({ shown }) => shown).map(({ hunk }) => hunkId(hunk.part));
  const stopIds = guideParts.filter(({ stop }) => isShown(sections, stop)).map(({ stop }) => stop.id);
  const layoutKey = JSON.stringify([shownIds, stopIds]);

  useEffect(() => {
    if (!view || places.length === 0) return;
    function findSection(
      current: string | null,
      free = readFreeSpan(),
      regions = readRegions(shownIds),
    ) {
      if (stopIds.length === 0) return;
      const canMark = current !== null && mayMark({ regions, id: current, free });
      const onLine = canMark ? null : readIdOnLine(stopIds.map(sectionId), free);
      setStopOnLine(stopIds.find((stopId) => sectionId(stopId) === onLine) ?? null);
      const notPassed = readIdsNotPassed(stopIds.map(sectionTextId), free);
      setTextsOnPage((before) => (before.join() === notPassed.join() ? before : notPassed));
    }
    function staysAtEnd(free: ReturnType<typeof readFreeSpan>) {
      if (endPart === null) return false;
      const id = sectionEndId(endPart.stop.id);
      return mayMark({ regions: [{ id, span: readSpan(id) }], id, free });
    }
    function onScroll() {
      const free = readFreeSpan();
      const regions = readRegions(shownIds);
      if (staysAtEnd(free)) {
        findSection(activeHunk, free, regions);
        return;
      }
      const next = pickCurrent({
        regions,
        current: activeHunk,
        free,
        held: currentHeld(readFocus()),
      });
      if (next !== null && (atEnd || next !== activeHunk)) setCurrentHunk(next);
      findSection(next, free, regions);
    }
    findSection(activeHunk);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [activeHunk, atEnd, layoutKey, setCurrentHunk, view]);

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
        setFolds((prev) => {
          const copy = new Map(prev);
          for (const each of markedIds) copy.delete(each);
          if (kept !== null && markedIds.includes(kept)) copy.set(kept, false);
          return copy;
        });
        setLastMarked(remembered);
        setBack(null);
      });
      const statusWord = STATUS_ANNOUNCEMENT[markToStatus(action.mark)];
      const count = markedIds.length;
      const what = action.action === "mark" ? "Marked" : `Marked ${count} ${count === 1 ? "hunk" : "hunks"}`;
      const { chosenOrder: orderNow, openStops: stopsNow, sections: sectionsNow } = latestRef.current;
      const nextPlaces = placesOf(next, orderNow, stopsNow, sectionsNow);
      const nextGuide = orderNow === "model" ? openGuideOf(next) : null;
      const nextParts = nextGuide ? partsOf(nextGuide) : [];
      const stopId = nextPlaces.find(({ hunk }) => hunkId(hunk.part) === afterId)?.stopId;
      const part = nextParts.find(({ stop }) => stop.id === stopId);
      if (goOn && part && isMarked(part, next.layers)) {
        announce(`${what}: ${statusWord}. ${endText(part, nextParts.length)}`);
        goToSectionEnd(part.stop, afterId);
        return;
      }
      const left = part
        ? `${countUnmarked(guideHunks(part.stop, next.layers))} with no mark in section ${part.number}`
        : `${countUnitHunks(next.layers).unmarked} with no mark`;
      announce(`${what}: ${statusWord}. ${left}.`);
      if (!goOn) return;

      const inSection = part ? nextPlaces.filter((place) => place.stopId === part.stop.id) : nextPlaces;
      const target = nextUnmarked(inSection, afterId);
      if (!target) {
        closeFormRef.current?.focus({ preventScroll: true });
        closeFormRef.current?.scrollIntoView({ block: "start" });
        movedByItself(MOVED_TO_END);
        return;
      }
      focusPlace(target);
      movedByItself(MOVED_TO_NEXT);
    },
    [announce, api, enqueueView, focusPlace, goToSectionEnd, id, isCovered, movedByItself, placesOf],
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

  useSteadyFolds();

  const foldHunks = useCallback((hunks: readonly HunkView[], folded: boolean) => {
    flushSync(() => {
      setFolds((prev) => new Map([...prev, ...hunks.map(({ part }) => [hunkId(part), folded] as const)]));
    });
    const at = latestRef.current.activeHunk;
    const span = at === null ? null : readSpan(at);
    const hidesCurrent = folded && hunks.some(({ part }) => hunkId(part) === at);
    if (at !== null && hidesCurrent && span !== null && span.top < readFreeSpan().top) {
      document.getElementById(at)?.scrollIntoView({ block: "start" });
    }
  }, []);

  const foldCurrent = useCallback(
    (whole: boolean) => {
      if (!activePlace?.shown) return;
      const hunks = whole
        ? places.filter((place) => place.stopKey === activePlace.stopKey).map(({ hunk }) => hunk)
        : [activePlace.hunk];
      const folded = !hunks.every((hunk) => isFolded(folds, hunk));
      foldHunks(hunks, folded);
      announce(folded ? "Code hidden" : "Code shown");
    },
    [activePlace, announce, foldHunks, folds, places],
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
      if (atEnd && (decision === "mark" || decision === "bring_into_view")) {
        refuse(markPlace(targetId), SECTION_MARKED);
        return;
      }
      const atCloseForm = document.activeElement !== null && document.activeElement === closeFormRef.current;
      if (atCloseForm && hunk.status !== "open" && (decision === "mark" || decision === "bring_into_view")) {
        refuse(markPlace(targetId), AT_CLOSE_FORM);
        return;
      }
      if (hunk.status === "open" && isFolded(folds, hunk) && (decision === "mark" || decision === "bring_into_view")) {
        foldHunks([hunk], false);
        focusPlace(activePlace);
        movedByItself(CODE_WAS_FOLDED);
        refuse(markPlace(targetId), CODE_WAS_FOLDED);
        return;
      }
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
          movedByItself(BROUGHT_INTO_VIEW);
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
    [
      activePlace,
      atEnd,
      focusPlace,
      foldHunks,
      folds,
      inPlace,
      isSettling,
      locked,
      movedByItself,
      refuse,
      saveMark,
      waitsForSave,
    ],
  );

  const markSeveral = useCallback(
    (placeKey: string, mark: Mark, marked: MarkedPlace) => {
      const last = marked.parts.at(-1);
      if (locked || !last) return;
      const noteAt = activeHunk === null ? "" : markPlace(activeHunk);
      if (waitsForSave()) {
        refuse(noteAt, STILL_SAVING);
        return;
      }
      if (isSettling()) {
        refuse(noteAt, autoMoveRef.current?.note ?? MOVED_TO_NEXT);
        return;
      }
      const ids = new Set(marked.parts.map(hunkId));
      const unseen = places.map(({ hunk }) => hunk).filter((hunk) => ids.has(hunkId(hunk.part)) && isFolded(folds, hunk));
      if (unseen.length > 0) {
        foldHunks(unseen, false);
        movedByItself(CODE_WAS_FOLDED);
        refuse(noteAt, CODE_WAS_FOLDED);
        return;
      }
      void saveMark(
        placeKey,
        { action: "mark_parts", parts: [...marked.parts], mark },
        marked.parts.map(hunkId),
        hunkId(last),
        { ...marked, statusLabel: STATUS_ANNOUNCEMENT[markToStatus(mark)] },
      );
    },
    [activeHunk, foldHunks, folds, isSettling, locked, movedByItself, places, refuse, saveMark, waitsForSave],
  );

  const onMarkFile = useCallback(
    (fileKey: string, parts: readonly PartKey[], mark: Mark) => {
      const first = parts[0];
      if (first) markSeveral(`file:${fileKey}`, mark, { kind: "file", id: hunkId(first), path: first.path, parts });
    },
    [markSeveral],
  );

  const onMarkSection = useCallback(
    (part: GuidePart) => {
      const parts = places
        .filter(({ stopId, hunk }) => stopId === part.stop.id && hunk.status === "open")
        .map(({ hunk }) => hunk.part);
      const first = parts[0];
      if (!first) return;
      const marked: MarkedPlace = { kind: "section", id: hunkId(first), path: first.path, parts, number: part.number };
      markSeveral(sectionPlace(part.stop.id), "explained", marked);
    },
    [markSeveral, places],
  );

  const jumpToHunk = useCallback(
    (targetId: string) => {
      const place = places.find(({ hunk }) => hunkId(hunk.part) === targetId);
      if (!place) return;
      flushSync(() => setFolds((prev) => new Map(prev).set(targetId, false)));
      focusPlace(place);
    },
    [focusPlace, places],
  );

  const showLine = useCallback(
    (cite: CiteView): (() => void) | null => {
      const target = hunkAtLine(
        places.map(({ hunk }) => hunk),
        cite,
      );
      if (target === null) return null;
      return () => {
        setCited({ ...cite });
        jumpToHunk(target);
        const line = document.getElementById(target)?.querySelector(".is-cited");
        if (line) scrollToLine(line);
      };
    },
    [jumpToHunk, places],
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
        setBack(null);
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
    [asks, setCurrentHunk],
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
      const before = places[cursor - 1];
      const afterId = activePlace ? currentHunk : before ? hunkId(before.hunk.part) : null;
      const next = nextUnmarked(places, afterId);
      setDrawerOpen(false);
      if (next) focusPlace(next);
    },
    [activePlace, currentHunk, cursor, focusPlace, places],
  );

  const jumpPrev = useCallback(() => {
    const onHunk = activePlace !== undefined && !atEnd;
    const prev = onHunk ? places[cursor - 1] : cursorPlace;
    if (prev) focusPlace(prev);
  }, [activePlace, atEnd, cursor, cursorPlace, focusPlace, places]);

  const jumpNext = useCallback(() => {
    const next = activePlace ? places[cursor + 1] : cursorPlace;
    if (next) focusPlace(next);
  }, [activePlace, cursor, cursorPlace, focusPlace, places]);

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

  function openCurrent(site: "github" | "linear") {
    const layer = view?.layers.find((each) => each.ref.number === activePlace?.hunk.part.pr) ?? view?.layers[0];
    const url = layer?.links[site];
    if (url !== undefined) window.open(url, "_blank", "noopener,noreferrer");
  }

  useKeys(
    {
      j: jumpNext,
      k: jumpPrev,
      n: () => jumpNextOpen(),
      "1": () => markCurrent("explained"),
      "2": () => markCurrent("gap"),
      "3": () => markCurrent("skip"),
      "4": () => markCurrent("not_applicable"),
      u: undoLastMark,
      f: () => foldCurrent(false),
      F: () => foldCurrent(true),
      o: toggleCurrentCard,
      a: openAsk,
      g: () => openCurrent("github"),
      l: () => openCurrent("linear"),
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

  const toggleCardFull = useCallback((cardId: string) => {
    setClosedCards((prev) => flipped(prev, cardId));
  }, []);

  const selectHunk = useCallback((part: PartKey) => {
    autoMoveRef.current = null;
    setCurrentHunk(hunkId(part));
  }, [setCurrentHunk]);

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
    atEnd,
    openStops,
    sections,
    guide,
    readPart,
    notePart,
    cited,
    folds,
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
      activeHunk !== null &&
      refusal?.place === markPlace(activeHunk) &&
      (unitIsSaving || !refusal.untilSaved) &&
      (atEnd || refusal.message !== SECTION_MARKED)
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
    toggleSupporting,
    goToSection,
    goToNextSection,
    back: order === "model" ? back : null,
    startFromTop,
    timeNotSaved,
    changeReadingTime,
    headerRef,
    showLine,
    onMarkSection,
    selectHunk,
    selectFromRail,
    foldHunks,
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
