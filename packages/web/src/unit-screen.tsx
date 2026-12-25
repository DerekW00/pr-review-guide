import { showBidi } from "@prg/core";
import { useEffect, useId } from "react";
import type { Api } from "./api.js";
import type { ContextApi } from "./context-api.js";
import { useAnnounce, useInShell, useWrapLines } from "./app.js";
import { useGuideWriter } from "./generate-guide.js";
import { openGuideOf, partsOf } from "./guide-parts.js";
import type { LiveApi } from "./live-stream.js";
import { counterText } from "./marks.js";
import { UnitCompanion } from "./unit-companion.js";
import { UnitDock } from "./unit-dock.js";
import { UnitRail } from "./unit-rail.js";
import { UnitStream } from "./unit-stream.js";
import { useMediaQuery } from "./use-media-query.js";
import { useUnitScreen } from "./use-unit-screen.js";
import { useWriterControls, WriterContext } from "./writer-line.js";
import type { WritersApi } from "./writers-api.js";

interface UnitScreenProps {
  readonly id: string;
  readonly api: Api;
  readonly live?: LiveApi | null;
  readonly context?: ContextApi | null;
  readonly writers?: WritersApi | null;
  readonly now?: (() => number) | undefined;
}

export function UnitScreen({ id, api, live = null, context = null, writers = null, now }: UnitScreenProps) {
  const inShell = useInShell();
  const parentAnnounce = useAnnounce();
  const wrapLines = useWrapLines();
  const state = useUnitScreen(id, api, live, now);
  const isDrawerMode = useMediaQuery("(max-width: 1179px)");
  const isNarrow = useMediaQuery("(max-width: 899px)");
  const railId = useId();
  const view = state.view;
  const { closeDrawer, setDrawerOpen } = state;
  const repository = view?.layers[0]?.ref;
  const writerControls = useWriterControls(
    writers,
    view?.id ?? id,
    repository ? `${repository.owner}/${repository.repo}` : "",
    state.onRefresh,
  );
  const writer = useGuideWriter({
    unitRef: view?.id ?? id,
    run: JSON.stringify([view?.id, view?.layers.map(({ ref, commit }) => [ref.number, commit])]),
    auto: view !== null && view.endState === null && state.guide === null && state.places.length > 0,
    model: view?.model,
    hasGuide: state.guide !== null,
    api: live,
    onDone: state.onRefresh,
    onAnnounce: state.announce,
    onWriterChanged: writerControls?.reportChanged,
    onStart: writerControls?.requestStarted,
  });

  useEffect(() => {
    if (!isDrawerMode) setDrawerOpen(false);
  }, [isDrawerMode, setDrawerOpen]);

  const locked = view !== null && view.endState !== null && !state.editingEnded;
  const guide = state.readPart === null ? null : openGuideOf(view);
  const counter = counterText(state.places, state.activeIndex, guide ? partsOf(guide) : []);

  return (
    <WriterContext value={writerControls}>
    <div className={isNarrow ? "unit is-narrow" : "unit"}>
      {!parentAnnounce && (
        <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
          {state.announcement}
        </div>
      )}

      {view === null ? (
        <div className="unit-loading">
          {!inShell && <a href="#">Queue</a>}
          <h1>{showBidi(id)}</h1>
          {state.error?.place === "load" ? (
            <div className="load-error">
              <p role="alert" className="failure">
                {state.error.message}
              </p>
              <button type="button" className="btn" onClick={state.retryLoad}>
                Try again
              </button>
            </div>
          ) : (
            <p className="loading-line">Loading…</p>
          )}
        </div>
      ) : (
        <>
          <div className="workbench">
            <UnitRail
              railId={railId}
              view={view}
              readPart={state.readPart}
              counts={state.counts}
              places={state.places}
              activeHunk={state.activeHunk}
              isDrawerMode={isDrawerMode}
              isNarrow={isNarrow}
              drawerOpen={state.drawerOpen}
              onCloseDrawer={closeDrawer}
              onSelectPlace={state.selectFromRail}
              onGoToSection={state.goToSection}
              onJumpNextOpen={state.jumpNextOpen}
              onJumpToDepth={state.jumpToDepth}
              onJumpToEnd={state.jumpToEnd}
              onJumpToRecord={state.jumpToRecord}
            />

            <UnitStream
              unitId={id}
              railId={railId}
              view={view}
              state={state}
              live={live}
              context={context}
              writer={writer}
              isDrawerMode={isDrawerMode}
              isNarrow={isNarrow}
              wrapLines={wrapLines}
            />

            {!isNarrow && (
              <UnitCompanion
                unitId={id}
                view={view}
                live={live}
                asks={state.asks}
                counts={state.counts}
                counter={counter}
                placesCount={state.places.length}
                activeIndex={state.activeIndex}
                activePlace={state.activePlace}
                atEnd={state.atEnd}
                notePart={state.notePart}
                isDrawerMode={isDrawerMode}
                locked={locked}
                busy={state.busy}
                pendingPlace={state.pendingPlace}
                error={state.error}
                onDismissError={state.dismissError}
                savingMark={state.savingMark}
                markErrors={state.markErrors}
                markHint={state.markHint}
                onDismissMarkError={state.dismissMarkError}
                failedElsewhere={state.failedElsewhere}
                onGoToHunk={state.jumpToHunk}
                askButtonRef={state.askButtonRef}
                lastMarked={state.lastMarked}
                takenBack={state.takenBack}
                onUndo={state.undoLastMark}
                onTakeBack={state.takeBackCurrent}
                closedCards={state.closedCards}
                wrapLines={wrapLines}
                onMark={state.markCurrent}
                onPrev={state.jumpPrev}
                onNext={state.jumpNext}
                onJumpNextOpen={state.jumpNextOpen}
                onGoBack={state.goBackToLastMarked}
                onJumpToEnd={() => state.jumpToEnd()}
                onCardAction={state.onCardAction}
                onToggleCardFull={state.toggleCardFull}
                unsaved={state.unsaved}
              />
            )}
          </div>

          {isNarrow && (
            <UnitDock
              view={view}
              counts={state.counts}
              counter={counter}
              placesCount={state.places.length}
              activeIndex={state.activeIndex}
              activePlace={state.activePlace}
              atEnd={state.atEnd}
              notePart={state.notePart}
              foldsMarks={state.readPart !== null}
              locked={locked}
              savingMark={state.savingMark}
              markErrors={state.markErrors}
              markHint={state.markHint}
              onDismissMarkError={state.dismissMarkError}
              failedElsewhere={state.failedElsewhere}
              onGoToHunk={state.jumpToHunk}
              lastMarked={state.lastMarked}
              takenBack={state.takenBack}
              onUndo={state.undoLastMark}
              onTakeBack={state.takeBackCurrent}
              onMark={state.markCurrent}
              onPrev={state.jumpPrev}
              onNext={state.jumpNext}
              onJumpNextOpen={state.jumpNextOpen}
              onGoBack={state.goBackToLastMarked}
              onJumpToEnd={() => state.jumpToEnd()}
              unsavedCount={state.unsaved.length}
              onJumpToUnsaved={state.jumpToUnsaved}
            />
          )}
        </>
      )}
    </div>
    </WriterContext>
  );
}
