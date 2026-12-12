import {
  useLayoutEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ToggleEvent,
} from "react";

export function positionChoicePopover(button: HTMLElement, menu: HTMLElement) {
  const rect = button.getBoundingClientRect();
  const viewportHeight = document.documentElement.clientHeight;
  const gap = 3;
  menu.style.left = `${rect.left}px`;
  menu.style.width = `${rect.width}px`;
  const below = viewportHeight - rect.bottom - gap;
  const above = rect.top - gap;
  const desiredHeight = Math.min(360, viewportHeight / 2, menu.scrollHeight + 2);
  const flip = below < desiredHeight && above > below;
  menu.style.maxHeight = `${Math.max(0, Math.min(desiredHeight, flip ? above : below))}px`;
  menu.style.top = flip ? "auto" : `${rect.bottom + gap}px`;
  menu.style.bottom = flip ? `${viewportHeight - rect.top + gap}px` : "auto";
  menu.setAttribute("data-positioned", "");
}

/** Native popover with single-choice menu keyboard navigation. */
export function useChoicePopover({
  selected,
  chooseFromTrigger,
  alignToTrigger = false,
}: {
  selected: number;
  chooseFromTrigger?: (index: number) => void;
  alignToTrigger?: boolean;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const typed = useRef({ prefix: "", time: 0 });

  useLayoutEffect(() => {
    const button = trigger.current;
    const surface = menu.current;
    if (!alignToTrigger || !expanded || !button || !surface) return;
    const reposition = () => positionChoicePopover(button, surface);
    function followScroll(event: Event) {
      if (event.target instanceof Node && event.target.contains(button)) reposition();
    }
    const visibility = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting && surface.matches(":popover-open")) surface.hidePopover();
    });
    visibility.observe(button);
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", followScroll, true);
    return () => {
      visibility.disconnect();
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", followScroll, true);
    };
  }, [alignToTrigger, expanded]);

  function choices() {
    return Array.from(
      menu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]') ?? [],
    );
  }

  function focusSelection() {
    const items = choices();
    const selection = items[selected];
    const option =
      selection && !selection.disabled ? selection : items.find((item) => !item.disabled);
    option?.focus({ preventScroll: true });
  }

  function dismiss(focus?: () => void) {
    menu.current?.hidePopover();
    if (focus) focus();
    else trigger.current?.focus({ preventScroll: true });
  }

  function navigate(event: KeyboardEvent) {
    if (event.ctrlKey || event.metaKey || event.altKey || event.nativeEvent.isComposing) return;
    const { key } = event;
    // Native visibility changes before the queued toggle event updates aria-expanded.
    const open = menu.current?.matches(":popover-open");
    if (open && (key === "Tab" || key === "Escape")) {
      if (key === "Escape") event.preventDefault();
      event.stopPropagation();
      dismiss();
      return;
    }

    const arrow = key === "ArrowDown" || key === "ArrowUp";
    if (arrow && !open) {
      event.preventDefault();
      event.stopPropagation();
      menu.current?.showPopover();
      focusSelection();
      return;
    }

    const all = choices();
    const items = all.filter((item) => !item.disabled);
    const current = open ? document.activeElement : all[selected];
    const index = items.findIndex((item) => item === current);
    let next: HTMLButtonElement | undefined;
    if (arrow) {
      const step = key === "ArrowDown" ? 1 : -1;
      next = items[(index + step + items.length) % items.length];
    } else if ((open || chooseFromTrigger) && (key === "Home" || key === "End")) {
      next = key === "Home" ? items[0] : items.at(-1);
    } else if ((open || chooseFromTrigger) && key.length === 1 && key !== " ") {
      const letter = key.toLowerCase();
      const prefix = event.timeStamp - typed.current.time < 700 ? typed.current.prefix : "";
      const search = prefix === letter ? letter : prefix + letter;
      typed.current = { prefix: search, time: event.timeStamp };
      const start = search.length === 1 ? index + 1 : Math.max(index, 0);
      next = [...items.slice(start), ...items.slice(0, start)].find((item) =>
        item.textContent?.trim().toLowerCase().startsWith(search),
      );
    } else {
      // Keep Space and editor or gameplay shortcuts with the focused menu.
      if (open && event.currentTarget === menu.current) event.stopPropagation();
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    if (!next) return;
    if (open) next.focus({ preventScroll: true });
    else chooseFromTrigger?.(all.indexOf(next));
  }

  function onToggle(event: ToggleEvent<HTMLDivElement>) {
    const visible = event.currentTarget.matches(":popover-open");
    setExpanded(visible);
    typed.current = { prefix: "", time: 0 };
    if (alignToTrigger) {
      if (visible && trigger.current) positionChoicePopover(trigger.current, event.currentTarget);
      else event.currentTarget.removeAttribute("data-positioned");
    }
    if (visible && !event.currentTarget.contains(document.activeElement)) focusSelection();
  }

  return {
    dismiss,
    triggerProps: {
      ref: trigger,
      "aria-haspopup": "menu" as const,
      "aria-expanded": expanded,
      "aria-controls": id,
      popoverTarget: id,
      onKeyDown: navigate,
    },
    menuProps: {
      id,
      ref: menu,
      popover: "auto" as const,
      onToggle,
      onKeyDown: navigate,
    },
  };
}
