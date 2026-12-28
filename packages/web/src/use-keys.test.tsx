import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { KEYS, type KeyName } from "./keys.js";
import { useKeys, type KeyHandlers } from "./use-keys.js";

function Harness({ handlers, enabled = true, dialogOpen = false }: { handlers: KeyHandlers; enabled?: boolean; dialogOpen?: boolean }) {
  useKeys(handlers, enabled);
  return (
    <div>
      <button type="button">focusable</button>
      <input aria-label="text input" />
      <input type="radio" aria-label="one of several" />
      <input type="checkbox" aria-label="point" />
      <textarea aria-label="notes" />
      <select aria-label="choice">
        <option value="a">a</option>
      </select>
      <div contentEditable suppressContentEditableWarning data-testid="editable">
        <span>child</span>
      </div>
      <div contentEditable="false" data-testid="not-editable">
        <span>plain</span>
      </div>
      <dialog open={dialogOpen}>open dialog</dialog>
    </div>
  );
}

describe("KEYS", () => {
  it("lists every required key with a short verdict-free label", () => {
    expect(KEYS.map((entry) => entry.key)).toEqual(["j", "k", "n", "1", "2", "3", "4", "u", "f", "F", "o", "a", "g", "l", "?"]);
    for (const entry of KEYS) {
      expect(entry.label.trim().length).toBeGreaterThan(0);
      expect(entry.label).not.toMatch(/approved|safe|LGTM|passed|learned|score|%/i);
    }
  });
});

describe("useKeys", () => {
  it("calls the matching handler for each registered key", () => {
    const called: KeyName[] = [];
    const handlers: KeyHandlers = Object.fromEntries(
      KEYS.map(({ key }) => [key, () => called.push(key)]),
    ) as KeyHandlers;
    render(<Harness handlers={handlers} />);
    for (const { key } of KEYS) {
      fireEvent.keyDown(document.body, { key, shiftKey: key === "?" || key === "F" });
    }
    expect(called).toEqual(["j", "k", "n", "1", "2", "3", "4", "u", "f", "F", "o", "a", "g", "l", "?"]);
  });

  it("ignores keys inside input, textarea, select and contenteditable", () => {
    const onJ = vi.fn();
    render(<Harness handlers={{ j: onJ }} />);
    fireEvent.keyDown(screen.getByLabelText("text input"), { key: "j" });
    fireEvent.keyDown(screen.getByLabelText("notes"), { key: "j" });
    fireEvent.keyDown(screen.getByLabelText("choice"), { key: "j" });
    fireEvent.keyDown(screen.getByTestId("editable"), { key: "j" });
    fireEvent.keyDown(screen.getByTestId("editable").firstElementChild!, { key: "j" });
    expect(onJ).not.toHaveBeenCalled();

    fireEvent.keyDown(screen.getByTestId("not-editable").firstElementChild!, { key: "j" });
    expect(onJ).toHaveBeenCalledTimes(1);
  });

  it("keeps the keys on for a radio button and a checkbox, which take no letters", () => {
    const onJ = vi.fn();
    render(<Harness handlers={{ j: onJ }} />);
    fireEvent.keyDown(screen.getByLabelText("one of several"), { key: "j" });
    fireEvent.keyDown(screen.getByLabelText("point"), { key: "j" });
    expect(onJ).toHaveBeenCalledTimes(2);
  });

  it("takes one mark for one press, however long the key is held", () => {
    const onMark = vi.fn();
    const onJ = vi.fn();
    render(<Harness handlers={{ "1": onMark, j: onJ }} />);
    fireEvent.keyDown(document.body, { key: "1" });
    fireEvent.keyDown(document.body, { key: "1", repeat: true });
    fireEvent.keyDown(document.body, { key: "1", repeat: true });
    expect(onMark).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document.body, { key: "j" });
    fireEvent.keyDown(document.body, { key: "j", repeat: true });
    expect(onJ).toHaveBeenCalledTimes(2);
  });

  it("ignores keys while ctrl, meta or alt is down", () => {
    const onJ = vi.fn();
    render(<Harness handlers={{ j: onJ }} />);
    fireEvent.keyDown(document.body, { key: "j", ctrlKey: true });
    fireEvent.keyDown(document.body, { key: "j", metaKey: true });
    fireEvent.keyDown(document.body, { key: "j", altKey: true });
    expect(onJ).not.toHaveBeenCalled();
  });

  it("ignores keys while a dialog is open", () => {
    const onJ = vi.fn();
    const onHelp = vi.fn();
    render(<Harness handlers={{ j: onJ, "?": onHelp }} dialogOpen />);
    fireEvent.keyDown(document.body, { key: "j" });
    fireEvent.keyDown(document.body, { key: "?", shiftKey: true });
    expect(onJ).not.toHaveBeenCalled();
    expect(onHelp).not.toHaveBeenCalled();
  });

  it("ignores keys when disabled and cleans up on unmount", () => {
    const onJ = vi.fn();
    const { rerender, unmount } = render(<Harness handlers={{ j: onJ }} enabled={false} />);
    fireEvent.keyDown(document.body, { key: "j" });
    expect(onJ).not.toHaveBeenCalled();

    rerender(<Harness handlers={{ j: onJ }} enabled />);
    fireEvent.keyDown(document.body, { key: "j" });
    expect(onJ).toHaveBeenCalledTimes(1);

    unmount();
    fireEvent.keyDown(document.body, { key: "j" });
    expect(onJ).toHaveBeenCalledTimes(1);
  });
});
