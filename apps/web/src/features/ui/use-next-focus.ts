import { useCallback, useEffect, useRef } from "react";

const controls = "button:enabled, input:enabled, a[href]";

/** Moves the keyboard into `area`, unless the reader has already gone somewhere else. False while nothing in it can be used yet. */
export function focusNext(area: Element, preferred?: string) {
  const { activeElement: active } = document;
  // A dialog that is closing still holds the focus of the button that confirmed the step.
  if (active && active !== document.body && !area.contains(active) && !active.closest('[role="alertdialog"]')) return true;
  const next = (preferred && area.querySelector<HTMLElement>(`[data-action="${preferred}"]:enabled`)) || area.querySelector<HTMLElement>(controls);
  next?.focus();
  return next !== null;
}

/**
 * After the reader's own action, puts the keyboard back on the button they pressed, or on the first control of the step
 * that replaced it. Call `expect` when the action starts. A change that arrives from elsewhere never moves the keyboard.
 */
export function useNextFocus(step: string | undefined) {
  const pressed = useRef<string>(null);
  const area = useRef<HTMLElement>(null);
  const current = useRef(step);

  const move = useCallback(() => {
    // The step before fades out first. Until the new one is on screen, there is nothing to move to.
    if (!pressed.current || area.current?.dataset.step !== current.current) return;
    if (area.current && focusNext(area.current, pressed.current)) pressed.current = null;
  }, []);
  useEffect(() => { current.current = step; move(); });

  return {
    area: useCallback((node: HTMLElement | null) => { area.current = node; if (node) move(); }, [move]),
    expect: (action: string) => { pressed.current = action; },
  };
}
