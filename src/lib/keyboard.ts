// On-screen keyboard: opening it right from the tap that opens a form, and keeping sheets above it.
//
// iOS opens the keyboard only for a focus() made inside the tap itself, but the form mounts a moment later.
// So the tap focuses a hidden field at the top of the screen, and the form then moves the focus
// to its title field: moving focus between fields keeps the keyboard open.
//
// iOS doesn't shrink the page for the keyboard: it covers the bottom and may pan the visible area up.
// trackViewport() writes the visible area into CSS variables, and sheets fit into it, so the keyboard
// slides in under the sheet's last row instead of pushing the whole app up.

let proxy: HTMLInputElement | undefined;

/** Call synchronously in a tap handler that opens a form with focusField(). */
export function primeKeyboard(): void {
  if (!proxy) {
    proxy = document.createElement('input');
    proxy.setAttribute('aria-hidden', 'true');
    proxy.tabIndex = -1;
    // 16px or more, or iOS zooms in on focus; at the top, so nothing has to scroll to show it.
    proxy.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;font-size:16px;border:0;padding:0';
    document.body.appendChild(proxy);
  }
  proxy.value = '';
  beforeFocus(proxy);
  proxy.focus({ preventScroll: true });
}

/** Moves the focus to the form's field, keeping whatever was already typed into the hidden one. */
export function focusField(el: HTMLInputElement | HTMLTextAreaElement | undefined, set: (typed: string) => void): void {
  if (!el) return;
  const typed = proxy && document.activeElement === proxy ? proxy.value : '';
  if (typed) set(typed);
  beforeFocus(el);
  el.focus({ preventScroll: true });
}

/** Keeps --vv-top and --vv-height on <html> equal to the visible area, and the kb class while the keyboard is up. */
export function trackViewport(): () => void {
  const vv = window.visualViewport;
  if (!vv) return () => {};
  const root = document.documentElement;
  const update = () => {
    root.style.setProperty('--vv-top', `${vv.offsetTop}px`);
    root.style.setProperty('--vv-height', `${vv.height}px`);
    root.classList.toggle('kb', root.clientHeight - vv.height > 120);
  };
  update();
  vv.addEventListener('resize', update);
  vv.addEventListener('scroll', update);
  return () => {
    vv.removeEventListener('resize', update);
    vv.removeEventListener('scroll', update);
  };
}

// ——— The bar over the keyboard (an experiment, off by default) ———
//
// On the iPhone Safari puts a bar with ↑ ↓ ✓ over the keyboard of every field, and a web page has no way to turn it
// off. The trick tried here: at the moment a field gets the focus it says it needs no keyboard (inputmode="none"), so
// iOS may not build the bar, and a moment later it gets its own input mode back, so the keyboard comes up. Nothing
// promises it works on every iOS version, so it is a setting of the device: if the keyboard stops coming up or
// blinks, it is turned off.

const BAR_KEY = 'calendar.hideKeyboardBar';
/** How long a field says it needs no keyboard, ms. */
const QUIET_MS = 100;

export const isIos = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

let hideBar = false;
/** The input mode a field had before it was told it needs no keyboard: null when it had none. */
const saved = new WeakMap<Element, string | null>();

function textField(t: EventTarget | null): HTMLInputElement | HTMLTextAreaElement | null {
  if (t instanceof HTMLTextAreaElement) return t.readOnly || t.disabled ? null : t;
  if (t instanceof HTMLInputElement && !t.readOnly && !t.disabled && /^(text|search|email|url|tel|password|number)$/.test(t.type)) return t;
  return null;
}

function quiet(el: Element): void {
  if (saved.has(el)) return;
  saved.set(el, el.getAttribute('inputmode'));
  el.setAttribute('inputmode', 'none');
}

function restore(el: Element): void {
  if (!saved.has(el)) return;
  const mode = saved.get(el);
  saved.delete(el);
  if (mode == null) el.removeAttribute('inputmode');
  else el.setAttribute('inputmode', mode);
}

/** Before a field is focused from code: the hidden field of a tap, the title of a form. */
function beforeFocus(el: Element): void {
  if (hideBar) quiet(el);
}

// A finger on a field: it says so before the focus comes; if no focus comes (a scroll), it is put back.
const onTouch = (e: TouchEvent) => {
  const el = textField(e.target);
  if (!el || el === document.activeElement) return;
  quiet(el);
  setTimeout(() => document.activeElement !== el && restore(el), 1000);
};
const onFocus = (e: FocusEvent) => {
  const el = textField(e.target);
  if (!el) return;
  quiet(el);
  setTimeout(() => restore(el), QUIET_MS);
};
const onBlur = (e: FocusEvent) => {
  const el = textField(e.target);
  if (el) restore(el);
};

export function hidesKeyboardBar(): boolean {
  return hideBar;
}

export function setHideKeyboardBar(on: boolean, persist = true): void {
  if (persist) localStorage.setItem(BAR_KEY, on ? '1' : '0');
  if (on === hideBar) return;
  hideBar = on;
  const listen = on ? document.addEventListener.bind(document) : document.removeEventListener.bind(document);
  listen('touchstart', onTouch as EventListener, { capture: true, passive: true } as AddEventListenerOptions);
  listen('focusin', onFocus as EventListener, true);
  listen('focusout', onBlur as EventListener, true);
}

if (isIos && localStorage.getItem(BAR_KEY) === '1') setHideKeyboardBar(true, false);
