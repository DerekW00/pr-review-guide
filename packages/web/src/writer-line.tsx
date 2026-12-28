import {
  PROVIDER_NAMES,
  showBidi,
  type Access,
  type AccessView,
  type ModelView,
  type ProviderView,
  type WriterChoice,
  type WriterPair,
  type WritersView,
} from "@prg/core";
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import { WriterRefused, type WritersApi } from "./writers-api.js";
import "./live.css";

export const ACCESS_NAMES: Readonly<Record<Access, string>> = { plan: "plan sign-in", key: "API key" };
const ACCESS_LABELS: Readonly<Record<Access, string>> = { plan: "Plan sign-in", key: "API key" };
const CHANGED = "The writer changed. Nothing was sent.";

export interface WriterControls {
  readonly api: WritersApi;
  readonly unitRef: string;
  readonly repository: string;
  readonly version: number;
  readonly notice: string | null;
  readonly reportChanged: (turn?: number) => void;
  readonly requestStarted: () => void;
  readonly saved: () => Promise<void>;
}

export const WriterContext = createContext<WriterControls | null>(null);

export function useWriterControls(
  api: WritersApi | null,
  unitRef: string,
  repository: string,
  refresh: () => Promise<void> | void,
): WriterControls | null {
  const [version, setVersion] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  const reportedRef = useRef(new Set<number>());

  const reportChanged = useCallback((turn?: number) => {
    if (turn !== undefined) {
      if (reportedRef.current.has(turn)) return;
      reportedRef.current.add(turn);
    }
    setNotice(CHANGED);
    setVersion((before) => before + 1);
    void refreshRef.current();
  }, []);

  const requestStarted = useCallback(() => setNotice(null), []);

  const saved = useCallback(async () => {
    setNotice(null);
    setVersion((before) => before + 1);
    await refreshRef.current();
  }, []);

  return useMemo(
    () => (api ? { api, unitRef, repository, version, notice, reportChanged, requestStarted, saved } : null),
    [api, unitRef, repository, version, notice, reportChanged, requestStarted, saved],
  );
}

export function RouteOffLine({
  repository,
  settingsFile,
}: {
  readonly repository: string;
  readonly settingsFile: string | undefined;
}) {
  return (
    <div className="live-writer">
      <p className="live-meta">
        {`To change the writer, add this to ${showBidi(settingsFile ?? "settings.json")}:`}
      </p>
      <code className="live-writer-setting">{showBidi(`"modelRoute": { "${repository}": "cli" }`)}</code>
    </div>
  );
}

function capitalized(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function accessOf(provider: ProviderView | undefined, access: Access): AccessView | undefined {
  return provider?.accesses.find((each) => each.access === access);
}

function ProviderChoices({
  view,
  selected,
  onPick,
}: {
  readonly view: WritersView;
  readonly selected: WriterChoice;
  readonly onPick: (provider: ProviderView) => void;
}) {
  const name = useId();
  return (
    <fieldset className="live-writer-group">
      <legend className="live-scope-legend">Provider</legend>
      {view.providers.map((provider) => {
        const access = accessOf(provider, selected.access) ?? provider.accesses[0];
        return (
          <label key={provider.provider} className="live-writer-option">
            <input
              type="radio"
              name={name}
              checked={selected.provider === provider.provider}
              onChange={() => onPick(provider)}
            />
            <span>
              <strong>{showBidi(provider.name)}</strong>
              {access && <span className="live-meta">{`Code goes to ${showBidi(access.goesTo)}.`}</span>}
              {provider.keptTool !== null && <span className="live-meta">{showBidi(provider.keptTool)}</span>}
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}

function AccessChoices({
  provider,
  selected,
  onPick,
}: {
  readonly provider: ProviderView;
  readonly selected: WriterChoice;
  readonly onPick: (access: Access) => void;
}) {
  const name = useId();
  return (
    <fieldset className="live-writer-group">
      <legend className="live-scope-legend">Access</legend>
      {provider.accesses.map((access) => (
        <label key={access.access} className="live-writer-option">
          <input
            type="radio"
            name={name}
            checked={selected.access === access.access}
            disabled={!access.ready}
            onChange={() => onPick(access.access)}
          />
          <span>
            <strong>{ACCESS_LABELS[access.access]}</strong>
            <span className="live-meta">
              {access.ready ? `Ready. Paid by ${showBidi(access.paidBy)}.` : showBidi(access.why)}
              {access.ready && access.access === "key" && " Billed for each call."}
            </span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

function ChangePanel({
  id,
  controls,
  onRouteOff,
  onClose,
}: {
  readonly id: string;
  readonly controls: WriterControls;
  readonly onRouteOff: () => void;
  readonly onClose: () => void;
}) {
  const { api, unitRef, repository, version } = controls;
  const modelId = useId();
  const [view, setView] = useState<WritersView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<WriterChoice | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [checks, setChecks] = useState(0);
  const askedRef = useRef(0);
  const routeOffRef = useRef(onRouteOff);
  routeOffRef.current = onRouteOff;

  const cancelledRef = useRef(false);
  const focusAfterCancel = useCallback((node: HTMLButtonElement | null) => {
    if (!node || !cancelledRef.current) return;
    cancelledRef.current = false;
    node.focus();
  }, []);

  const focusOnMount = useCallback((node: HTMLDivElement | null) => node?.focus(), []);

  const fail = useCallback((failure: unknown) => {
    if (failure instanceof WriterRefused && failure.code === "route_off") routeOffRef.current();
    else setError(failure instanceof Error ? failure.message : String(failure));
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const again = checks > askedRef.current;
    askedRef.current = checks;
    setError(null);
    setDraft(null);
    setConfirming(false);
    api.writers(unitRef, again, controller.signal).then(
      (next) => {
        if (!controller.signal.aborted) setView(next);
      },
      (failure: unknown) => {
        if (!controller.signal.aborted) fail(failure);
      },
    );
    return () => controller.abort();
  }, [api, unitRef, version, checks, fail]);

  const selected = draft ?? view?.choice;
  const provider = view?.providers.find((each) => each.provider === selected?.provider);
  const access = selected && accessOf(provider, selected.access);
  const models = access?.ready ? access.models : [];
  const modelIndex = Math.max(
    0,
    models.findIndex((each) => each.id === selected?.model),
  );
  const model = models[modelIndex];

  function pick(next: WriterChoice) {
    setDraft(next);
    setConfirming(false);
    setError(null);
  }

  async function save(choice: WriterChoice, confirmed: boolean) {
    setSaving(true);
    setError(null);
    try {
      await api.choose({ ref: unitRef, choice, confirmed });
      onClose();
      await controls.saved();
    } catch (failure) {
      if (failure instanceof WriterRefused && failure.code === "needs_confirmation") setConfirming(true);
      else fail(failure);
    } finally {
      setSaving(false);
    }
  }

  function use() {
    if (!view || !selected || !model) return;
    const choice = { ...selected, model: model.id };
    const pair: WriterPair = `${choice.provider}:${choice.access}`;
    if (view.confirmed.includes(pair)) void save(choice, false);
    else setConfirming(true);
  }

  return (
    <div id={id} className="live-writer-panel">
      {view === null && error === null && <p className="live-meta">Loading writers…</p>}
      {view && selected && (
        <>
          <ProviderChoices
            view={view}
            selected={selected}
            onPick={(next) => {
              const ready =
                next.accesses.find((each) => each.ready && each.access === selected.access) ??
                next.accesses.find((each) => each.ready);
              pick({ provider: next.provider, access: ready?.access ?? selected.access, model: selected.model });
            }}
          />
          {provider && (
            <AccessChoices provider={provider} selected={selected} onPick={(next) => pick({ ...selected, access: next })} />
          )}
          {model && (
            <div className="live-writer-group">
              <label htmlFor={modelId} className="live-scope-legend">
                Model
              </label>
              <select
                id={modelId}
                className="live-writer-select"
                value={modelIndex}
                onChange={(event) => {
                  const next = models[Number(event.target.value)];
                  if (next) pick({ ...selected, model: next.id });
                }}
              >
                {models.map((each, index) => (
                  <option key={index} value={index}>
                    {showBidi(each.label)}
                  </option>
                ))}
              </select>
            </div>
          )}
        </>
      )}
      {error !== null && (
        <p className="live-writer-error" role="alert">
          {showBidi(error)}
        </p>
      )}
      {confirming && provider && access && model && selected ? (
        <div
          ref={focusOnMount}
          tabIndex={-1}
          className="live-writer-confirm"
          role="group"
          aria-label="Confirm the writer"
        >
          <p>{`Send code of ${showBidi(repository)} to ${showBidi(access.goesTo)}?`}</p>
          <p>
            {selected.access === "key"
              ? `${capitalized(showBidi(access.paidBy))} is billed for each call.`
              : `prg uses ${showBidi(access.paidBy)} on the machine where it runs.`}
          </p>
          <p>After this, opening a unit without a guide sends its code and PR description.</p>
          <p>Check your employer's rules.</p>
          <div className="live-actions">
            <button
              type="button"
              className="live-btn live-btn-primary"
              disabled={saving}
              onClick={() => void save({ ...selected, model: model.id }, true)}
            >
              {`Use ${showBidi(provider.name)}`}
            </button>
            <button
              type="button"
              className="live-btn"
              onClick={() => {
                cancelledRef.current = true;
                setConfirming(false);
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="live-actions">
          {view && (
            <>
              <button
                ref={focusAfterCancel}
                type="button"
                className="live-btn live-btn-primary"
                disabled={!model || saving}
                onClick={use}
              >
                Use this writer
              </button>
              <button type="button" className="live-btn" onClick={() => setChecks((before) => before + 1)}>
                Check again
              </button>
            </>
          )}
          <button type="button" className="live-btn" onClick={onClose}>
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}

export function WriterLine({ model }: { readonly model: ModelView }) {
  const controls = useContext(WriterContext);
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [routeOff, setRouteOff] = useState(false);
  const changeRef = useRef<HTMLButtonElement>(null);
  const { choice } = model.writer;

  function close() {
    setOpen(false);
    changeRef.current?.focus();
  }

  return (
    <div className="live-writer">
      <div className="live-writer-line">
        <span>{`Writer: ${PROVIDER_NAMES[choice.provider]} · ${ACCESS_NAMES[choice.access]} · ${showBidi(model.model)}`}</span>
        {!model.writer.chosen && <span className="live-meta">{`Paid by ${showBidi(model.writer.paidBy)}.`}</span>}
        {controls && !routeOff && (
          <button
            ref={changeRef}
            type="button"
            className="live-btn"
            aria-expanded={open}
            aria-controls={open ? panelId : undefined}
            onClick={() => setOpen((before) => !before)}
          >
            Change
          </button>
        )}
      </div>
      {controls && controls.notice !== null && (
        <p className="live-meta" role="status">
          {controls.notice}
        </p>
      )}
      {controls &&
        (routeOff ? (
          <RouteOffLine repository={controls.repository} settingsFile={undefined} />
        ) : (
          open && <ChangePanel id={panelId} controls={controls} onRouteOff={() => setRouteOff(true)} onClose={close} />
        ))}
    </div>
  );
}
