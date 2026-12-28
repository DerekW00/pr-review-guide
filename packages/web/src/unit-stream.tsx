import { DEPTHS, END_STATE_LABELS, minutesText, showBidi, type CardAction, type Depth, type HunkView, type UnitView } from "@prg/core";
import { formatLines } from "./live-format.js";
import { AskBox } from "./ask-box.js";
import { skipWith } from "./card-panel.js";
import { CardLinks } from "./card-links.js";
import { CloseForm } from "./close-form.js";
import type { ContextApi } from "./context-api.js";
import { ContextBlock } from "./context-block.js";
import { useDraft, type DraftName } from "./drafts.js";
import { GuideWriterPanel, type GuideWriter } from "./generate-guide.js";
import { GuideSection } from "./guide-section.js";
import { BACK_ID, notReadText, partsOf } from "./guide-parts.js";
import { HunkCards } from "./hunk-cards.js";
import { hasNotes, HunkNotes, notesOf, type NotesOfHunk } from "./hunk-notes.js";
import { InlineError } from "./inline-error.js";
import { LayerSection } from "./layer-section.js";
import type { LiveApi } from "./live-stream.js";
import { OverrideForm } from "./override-form.js";
import { PrLinkList } from "./pr-link-list.js";
import { NoRouteBox, whyNoGuide } from "./no-route-box.js";
import { hunkId, sameFile } from "./parts.js";
import { readAllText, READING_LINE_PLACE, READING_PLACE, ReadingBlock, ReadingLine } from "./reading-time.js";
import type { HunkSlots } from "./stop-section.js";
import { ThreadList } from "./thread-list.js";
import { UnsavedWords } from "./unsaved-words.js";
import { RouteOffLine } from "./writer-line.js";
import type { UnitScreenState } from "./use-unit-screen.js";

function DepthBars({ depth }: { depth: Depth }) {
  const filled = DEPTHS.indexOf(depth) + 1;
  return (
    <span className="depth-bars" aria-hidden="true">
      {DEPTHS.map((each, index) => (
        <i key={each} className={index < filled ? "on" : undefined} />
      ))}
    </span>
  );
}

function reasonOf({ hits }: NotesOfHunk): string {
  return JSON.stringify(hits.map(({ label, area, reason }) => [label, area, reason]));
}

interface PendingQuestion {
  readonly draft: DraftName;
  readonly skip: CardAction;
  readonly place: string;
}

interface UnitStreamProps {
  readonly unitId: string;
  readonly railId: string;
  readonly view: UnitView;
  readonly state: UnitScreenState;
  readonly live: LiveApi | null;
  readonly context: ContextApi | null;
  readonly writer: GuideWriter;
  readonly isDrawerMode: boolean;
  readonly isNarrow: boolean;
  readonly wrapLines: boolean;
}

export function UnitStream({
  unitId,
  railId,
  view,
  state,
  live,
  context,
  writer,
  isDrawerMode,
  isNarrow,
  wrapLines,
}: UnitStreamProps) {
  const locked = view.endState !== null && !state.editingEnded;
  const { guide } = state;
  const isStack = view.layers.length > 1;
  const singleLayer = view.layers.length === 1 ? view.layers[0] : undefined;
  const unitTitle = isStack ? `Stack of ${view.layers.length} pull requests` : (view.layers[0]?.title ?? view.id);
  const missing = view.guide === undefined || view.guide.state === "open" ? "none" : view.guide.state;
  const firstRef = view.layers[0]?.ref;
  const repository = firstRef ? `${firstRef.owner}/${firstRef.repo}` : undefined;
  const writerPanel =
    view.model && live ? (
      <GuideWriterPanel
        writer={writer}
        model={view.model}
        hasGuide={guide !== null}
        origin={guide?.origin}
        repository={repository}
      >
        {guide === null && state.places.length > 0 && (
          <p className="live-meta">
            {whyNoGuide(missing)} {writer.running ? "Until it is written, the" : "The"} hunks are below in the order of
            the rules.
          </p>
        )}
      </GuideWriterPanel>
    ) : null;

  const { reading } = view;
  const saysWhereKept =
    reading !== undefined &&
    !reading.unreadable &&
    !state.timeNotSaved &&
    !reading.readBefore &&
    state.order === "model";
  const readingLine = saysWhereKept && (
    <ReadingLine
      keptIn={reading.keptIn}
      busy={state.busy}
      onTurnOff={() => void state.changeReadingTime({ on: false }, READING_LINE_PLACE)}
    />
  );
  const hasShortTitle = isStack && !isDrawerMode;
  const showsStackTitles = state.order === "model";

  const { area, open: card } = view.cards ?? {};
  const pending: PendingQuestion | null =
    area?.state === "open"
      ? { draft: ["area", unitId, area.area], skip: { action: "skip_area", area: area.area }, place: "area" }
      : card?.asks && card.state === "open"
        ? {
            draft: ["answer", unitId, card.card, card.meeting],
            skip: { action: "skip_card", card: card.card },
            place: "card",
          }
        : null;
  const [{ words: pendingWords }, , pendingDraft] = useDraft(...(pending?.draft ?? ["no-question", unitId]));
  const onSkipPending = pending
    ? (agreed: string) =>
        skipWith(pendingDraft, agreed, pending.skip, (action, stillAgreed) =>
          state.onCardAction(action, pending.place, stillAgreed),
        )
    : undefined;

  function renderAfterAsk(hunk: HunkView) {
    if (!view.model || !live) return null;
    const askOpen = state.asks.isOpen(hunk.part);
    const askLines = hunk.newRange.count > 0 ? hunk.newRange : hunk.oldRange;

    if (askOpen) {
      const askState = state.asks.stateFor(hunk.part, hunk.part.path, askLines, onSkipPending);
      return (
        <div className="live-ask-panel">
          <AskBox
            unitRef={view.id}
            part={hunk.part}
            path={hunk.part.path}
            lines={askLines}
            model={view.model}
            api={live}
            pendingQuestion={pending !== null}
            pendingWords={pendingWords}
            onSkipPending={onSkipPending}
            state={askState}
            announceExternally={true}
            layout="wide"
            focusSeq={askState.focusSeq}
            onClose={() => state.closeAsk(hunk.part)}
            onShowLine={state.showLine}
          />
        </div>
      );
    }
    if (!isNarrow) return null;
    return (
      <div className="ask-inline-toggle">
        <button
          ref={hunkId(hunk.part) === state.activeHunk ? state.askButtonRef : undefined}
          type="button"
          className="btn btn-sm ask-open-btn"
          aria-label={showBidi(`Ask about this hunk, ${hunk.part.path} ${formatLines(askLines)}`)}
          aria-expanded={false}
          onClick={() => state.asks.openAndFocus(hunk.part)}
        >
          Ask about this hunk
        </button>
      </div>
    );
  }

  function renderBack(hunk: HunkView) {
    if (state.back === null || state.back.hunk !== hunkId(hunk.part)) return null;
    const { text, resumed, atTop } = state.back;
    const notRead = resumed && guide ? notReadText(partsOf(guide), view.reading?.flagged ?? []) : null;
    return (
      <div id={BACK_ID} className="back-at">
        <p>{text}</p>
        {resumed && !atTop && (
          <button
            type="button"
            className="reading-switch"
            onClick={(event) => {
              event.stopPropagation();
              state.startFromTop();
            }}
          >
            Start from the top
          </button>
        )}
        {notRead !== null && <p className="not-read">{notRead}</p>}
      </div>
    );
  }

  function reasonIsAbove(hunk: HunkView): boolean {
    const at = state.places.find((place) => hunkId(place.hunk.part) === hunkId(hunk.part));
    if (!at) return false;
    const reason = reasonOf(notesOf(view, hunk, true));
    const inFile = state.places.filter(
      (place) => place.stopKey === at.stopKey && sameFile(place.hunk.part, hunk.part),
    );
    return inFile.slice(0, inFile.indexOf(at)).some((place) => reasonOf(notesOf(view, place.hunk, true)) === reason);
  }

  function renderNotes(hunk: HunkView) {
    if (!isNarrow) return null;
    const all = notesOf(view, hunk, true);
    const notes = reasonIsAbove(hunk) ? { ...all, hits: [] } : all;
    if (!hasNotes(notes)) return null;
    return (
      <div className="hunk-notes">
        <HunkNotes
          unitId={unitId}
          notes={notes}
          busy={state.busy}
          pendingPlace={state.pendingPlace}
          error={state.error}
          onDismissError={state.dismissError}
          closedCards={state.closedCards}
          wrapLines={wrapLines}
          sayWhereCardIs={false}
          onCardAction={state.onCardAction}
          onToggleCardFull={state.toggleCardFull}
        />
      </div>
    );
  }

  const slots: HunkSlots = {
    savingMark: state.savingMark,
    markErrors: state.markErrors,
    onDismissMarkError: state.dismissMarkError,
    currentHunk: state.activeHunk,
    folds: state.folds,
    wrapLines,
    cited: state.cited,
    locked,
    onSelect: state.selectHunk,
    onFold: state.foldHunks,
    onMarkFile: state.onMarkFile,
    beforeHunk: renderBack,
    afterHunk: (hunk) => (
      <>
        {renderNotes(hunk)}
        {view.cards && (
          <HunkCards
            unitId={unitId}
            cards={view.cards}
            hunk={hunk}
            busy={state.busy}
            saving={state.pendingPlace === "card"}
            error={state.error?.place === "card" ? state.error.message : null}
            onDismissError={state.dismissError}
            onCard={(action, stillAgreed) => state.onCardAction(action, "card", stillAgreed)}
            fullClosed={view.cards.open ? state.closedCards.has(view.cards.open.card) : false}
            onToggleFull={
              view.cards.open
                ? () => {
                    const cardId = view.cards?.open?.card;
                    if (cardId) state.toggleCardFull(cardId);
                  }
                : undefined
            }
            wrapLines={wrapLines}
          />
        )}
        {renderAfterAsk(hunk)}
      </>
    ),
  };

  return (
    <div className="code-pane">
      {view.endState !== null && (
        <div ref={state.endedBannerRef} tabIndex={-1} className="ended-banner">
          <p role="status">Ended as: {END_STATE_LABELS[view.endState]}</p>
          <div className="ended-banner-actions">
            <a href="#">Back to queue</a>
            <button
              type="button"
              className="btn btn-sm"
              aria-expanded={state.editingEnded}
              onClick={state.toggleEditingEnded}
            >
              Change this record
            </button>
          </div>
        </div>
      )}

      <header ref={state.headerRef} tabIndex={-1} className="unit-header">
        <div className="unit-title-row">
          <h1 className="unit-title">{showBidi(unitTitle)}</h1>
          {hasShortTitle && readingLine}
          {isDrawerMode && (
            <button
              ref={state.outlineBtnRef}
              type="button"
              className="btn btn-sm outline-toggle-btn"
              aria-expanded={state.drawerOpen}
              aria-controls={railId}
              onClick={() => state.setDrawerOpen((open) => !open)}
            >
              Outline
            </button>
          )}
        </div>

        <div className="unit-meta-row">
          <span className="depth-tag">
            <DepthBars depth={view.depth} />
            <span className="meta">
              {view.depth}
              {view.override && " (changed by you)"} · {minutesText(view.minutes)}
            </span>
          </span>
          {singleLayer && (
            <span className="pr-ref mono">
              #{singleLayer.ref.number} <PrLinkList number={singleLayer.ref.number} links={singleLayer.links} />
            </span>
          )}
          {isStack && (
            <ul className="stack-prs" aria-label="Pull requests in this stack">
              {view.layers.map((layer) => (
                <li key={layer.ref.number} className="pr-ref mono">
                  #{layer.ref.number} <PrLinkList number={layer.ref.number} links={layer.links} />
                </li>
              ))}
            </ul>
          )}
          <details className="unit-more">
            <summary>Details</summary>
            <p>{readAllText(view)}</p>
            <p className="mono">{showBidi(view.id)}</p>
            <ul aria-label="Commits">
              {view.layers.map((layer) => (
                <li key={layer.ref.number}>
                  <span className="mono">
                    #{layer.ref.number} · commit {layer.commit.slice(0, 7)}
                  </span>
                  {showsStackTitles && <span className="stack-title"> {showBidi(layer.title)}</span>}
                </li>
              ))}
            </ul>
          </details>
          {!hasShortTitle && readingLine}
        </div>

        {state.error?.place === READING_LINE_PLACE && (
          <InlineError message={state.error.message} onDismiss={state.dismissError} />
        )}

        {view.override && (
          <p className="override-note">
            Rules say {view.ruleDepth}. {showBidi(view.override.reason)}
          </p>
        )}
      </header>

      {view.about && (
        <ContextBlock unitId={view.id} about={view.about} api={context} hasGuide={guide !== null} />
      )}

      {guide ? (
        <GuideSection
          guide={guide}
          layers={view.layers}
          order={state.order}
          sections={state.sections}
          reading={reading}
          onOrder={state.changeOrder}
          onToggle={state.toggleGuideStop}
          onToggleSupporting={state.toggleSupporting}
          onMarkSection={state.onMarkSection}
          onNextSection={state.goToNextSection}
          onEndUnit={() => state.jumpToEnd()}
          onShowLine={state.showLine}
          footer={
            writerPanel ??
            (live && view.settingsFile !== undefined && repository !== undefined && (
              <RouteOffLine repository={repository} settingsFile={view.settingsFile} />
            ))
          }
          {...slots}
        />
      ) : (
        (writerPanel ??
        (state.places.length > 0 && firstRef && (
          <NoRouteBox missing={missing} repository={firstRef} settingsFile={view.settingsFile} />
        )))
      )}

      {state.order === "model"
        ? view.layers.map(
            (layer) =>
              layer.otherThreads.length > 0 && (
                <div key={layer.ref.number} className="other-threads">
                  <h3>Threads outside the shown hunks</h3>
                  <ThreadList threads={layer.otherThreads} />
                </div>
              ),
          )
        : view.layers.map((layer) => (
            <LayerSection
              key={layer.ref.number}
              layer={layer}
              openStops={state.openStops}
              onToggle={state.toggleRuleStop}
              showTitle={isStack}
              {...slots}
            />
          ))}

      {view.cards && (
        <CardLinks
          links={view.cards.links}
          busy={state.busy}
          pendingPlace={state.pendingPlace}
          error={state.error}
          onDismissError={state.dismissError}
          onCard={state.onCardAction}
        />
      )}

      <div className="unit-end">
        {isNarrow && <UnsavedWords texts={state.unsaved} sectionRef={state.unsavedRef} />}
        {!locked && (
          <>
            <OverrideForm
              unitId={unitId}
              open={state.depthOpen}
              onToggle={() => state.setDepthOpen((open) => !open)}
              formRef={state.overrideFormRef}
              currentDepth={view.depth}
              busy={state.busy}
              saving={state.pendingPlace === "override"}
              error={state.error?.place === "override" ? state.error.message : null}
              onDismissError={state.dismissError}
              onOverride={state.onOverride}
            />
            <CloseForm
              formRef={state.closeFormRef}
              busy={state.busy}
              saving={state.pendingPlace === "close"}
              error={state.error?.place === "close" ? state.error.message : null}
              onDismissError={state.dismissError}
              openHunks={view.openHunks}
              layers={view.layers}
              endState={view.endState}
              question={guide?.question ?? null}
              answer={guide?.answer}
              onShowLine={state.showLine}
              onClose={state.onClose}
              onFirstUnexplained={state.jumpFirstUnexplained}
            />
          </>
        )}

        <div ref={state.recordSectionRef} tabIndex={-1} className="record-section">
          <div className="end-actions">
            <button
              type="button"
              className="btn"
              aria-disabled={state.busy || undefined}
              onClick={state.onShowRecord}
            >
              Show the record page
            </button>
            {state.pendingPlace === "record" && <span className="saving-note">Saving…</span>}
          </div>
          {state.error?.place === "record" && (
            <InlineError message={state.error.message} onDismiss={state.dismissError} />
          )}
          {state.recordPage !== null && <pre className="record">{state.recordPage}</pre>}
        </div>
        <ReadingBlock
          reading={reading}
          busy={state.busy}
          error={state.error?.place === READING_PLACE ? state.error.message : null}
          onDismissError={state.dismissError}
          onChange={state.changeReadingTime}
        />
      </div>
    </div>
  );
}
