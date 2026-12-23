import { DEPTHS, END_STATE_LABELS, showBidi, type CardAction, type Depth, type HunkView, type UnitView } from "@prg/core";
import { AskBox } from "./ask-box.js";
import { skipWith } from "./card-panel.js";
import { CardLinks } from "./card-links.js";
import { CloseForm } from "./close-form.js";
import { useDraft, type DraftName } from "./drafts.js";
import { GenerateGuide } from "./generate-guide.js";
import { GuideSection } from "./guide-section.js";
import { HunkCards } from "./hunk-cards.js";
import { hasNotes, HunkNotes, notesOf } from "./hunk-notes.js";
import { InlineError } from "./inline-error.js";
import { LayerSection, LayerSummary } from "./layer-section.js";
import type { LiveApi } from "./live-stream.js";
import { OverrideForm } from "./override-form.js";
import { hunkAtLine } from "./marks.js";
import { hunkId } from "./parts.js";
import type { HunkSlots } from "./stop-section.js";
import { ThreadList } from "./thread-list.js";
import { UnsavedWords } from "./unsaved-words.js";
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
  isDrawerMode,
  isNarrow,
  wrapLines,
}: UnitStreamProps) {
  const locked = view.endState !== null && !state.editingEnded;
  const modelOrder = state.order === "model" && view.guide?.state === "open";
  const isStack = view.layers.length > 1;
  const singleLayer = view.layers.length === 1 ? view.layers[0] : undefined;
  const unitTitle = isStack ? `Stack of ${view.layers.length} pull requests` : (view.layers[0]?.title ?? view.id);
  const hasGuide = view.guide !== undefined && (view.guide.state === "open" || view.guide.state === "closed");
  const generateGuide =
    view.model && live ? (
      <GenerateGuide
        unitRef={view.id}
        model={view.model}
        hasGuide={hasGuide}
        api={live}
        onDone={state.onRefresh}
        onAnnounce={state.announce}
      />
    ) : null;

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
            onShowLine={(cite) => {
              const target = hunkAtLine(
                state.places.map((each) => each.hunk),
                cite,
              );
              return target === null ? null : () => state.jumpToHunk(target);
            }}
          />
        </div>
      );
    }
    if (!isNarrow || hunkId(hunk.part) !== state.activeHunk) return null;
    return (
      <div className="ask-inline-toggle">
        <button
          ref={state.askButtonRef}
          type="button"
          className="btn btn-sm ask-open-btn"
          aria-expanded={false}
          onClick={() => state.asks.openAndFocus(hunk.part)}
        >
          Ask about this hunk
        </button>
      </div>
    );
  }

  function renderNotes(hunk: HunkView) {
    if (!isNarrow) return null;
    const notes = notesOf(view, hunk, true);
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
    unfolded: state.unfolded,
    wrapLines,
    locked,
    onSelect: state.selectHunk,
    onToggleFold: state.toggleFold,
    onMarkFile: state.onMarkFile,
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

      <header className="unit-header">
        <div className="unit-title-row">
          <h1 className="unit-title">{showBidi(unitTitle)}</h1>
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
              {view.override && " (changed by you)"} · {view.timeBand.lowMinutes} to {view.timeBand.highMinutes} min
            </span>
          </span>
          <span className="unit-id mono">{showBidi(view.id)}</span>
          {singleLayer && (
            <span className="unit-commit mono">
              #{singleLayer.ref.number} · commit {singleLayer.commit.slice(0, 7)}
            </span>
          )}
        </div>

        {isStack && (
          <ul className="stack-prs" aria-label="Pull requests in this stack">
            {view.layers.map((layer) => (
              <li key={layer.ref.number} className="stack-pr-row mono">
                #{layer.ref.number} · commit {layer.commit.slice(0, 7)}
              </li>
            ))}
          </ul>
        )}

        {view.override && (
          <p className="override-note">
            Rules say {view.ruleDepth}. {showBidi(view.override.reason)}
          </p>
        )}
      </header>

      {view.guide === undefined && view.layers.length === 0 && generateGuide && (
        <div className="reasons-block">{generateGuide}</div>
      )}

      {modelOrder ? (
        <>
          {view.layers.map((layer) => (
            <LayerSummary key={layer.ref.number} layer={layer} showTitle={isStack} />
          ))}
          {view.guide && (
            <GuideSection
              guide={view.guide}
              layers={view.layers}
              order={state.order}
              openStops={state.openGuideStops}
              onOrder={state.changeOrder}
              onToggle={state.toggleGuideStop}
              footer={generateGuide}
              {...slots}
            />
          )}
          {view.layers.map(
            (layer) =>
              layer.otherThreads.length > 0 && (
                <div key={layer.ref.number} className="other-threads">
                  <h3>Threads outside the shown hunks</h3>
                  <ThreadList threads={layer.otherThreads} />
                </div>
              ),
          )}
        </>
      ) : (
        <>
          {view.guide && (
            <GuideSection
              guide={view.guide}
              layers={view.layers}
              order={state.order}
              openStops={state.openGuideStops}
              onOrder={state.changeOrder}
              onToggle={state.toggleGuideStop}
              footer={generateGuide}
              {...slots}
            />
          )}
          {view.layers.map((layer, index) => (
            <LayerSection
              key={layer.ref.number}
              layer={layer}
              openStops={state.openStops}
              onToggle={state.toggleRuleStop}
              showTitle={isStack}
              afterReasons={index === 0 && view.guide === undefined ? generateGuide : undefined}
              {...slots}
            />
          ))}
        </>
      )}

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
      </div>
    </div>
  );
}
