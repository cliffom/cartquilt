import { useRef, type ComponentPropsWithoutRef } from "react";

const tapTolerance = 8;

export function useTouchButtonAction(allowSecondaryTouch = false) {
  const touchButtonPress = useRef<{
    id: number;
    button: HTMLButtonElement;
    x: number;
    y: number;
  }>(undefined);
  const touchClickTarget = useRef<HTMLButtonElement>(undefined);

  return function buttonAction(
    action: () => void,
  ): Pick<
    ComponentPropsWithoutRef<"button">,
    "onPointerDown" | "onPointerMove" | "onPointerUp" | "onPointerCancel" | "onClick"
  > {
    return {
      onPointerDown(event) {
        const touch = event.pointerType === "touch";
        touchClickTarget.current = touch ? event.currentTarget : undefined;
        if (!touch || (!event.isPrimary && !allowSecondaryTouch)) return;
        touchButtonPress.current = {
          id: event.pointerId,
          button: event.currentTarget,
          x: event.clientX,
          y: event.clientY,
        };
      },
      onPointerMove(event) {
        const press = touchButtonPress.current;
        if (
          press?.id === event.pointerId &&
          Math.hypot(event.clientX - press.x, event.clientY - press.y) > tapTolerance
        )
          touchButtonPress.current = undefined;
      },
      onPointerUp(event) {
        const press = touchButtonPress.current;
        if (press?.id !== event.pointerId) return;
        touchButtonPress.current = undefined;
        const button = event.currentTarget;
        if (
          button !== press.button ||
          button.disabled ||
          Math.hypot(event.clientX - press.x, event.clientY - press.y) > tapTolerance ||
          !button.contains(document.elementFromPoint(event.clientX, event.clientY))
        )
          return;
        button.focus({ preventScroll: true });
        action();
      },
      onPointerCancel(event) {
        if (touchButtonPress.current?.id === event.pointerId) touchButtonPress.current = undefined;
      },
      onClick(event) {
        // WebKit can report the click after touch release as a mouse click without a mouse pointerdown.
        if (
          event.detail &&
          (touchClickTarget.current === event.currentTarget ||
            (event.nativeEvent instanceof PointerEvent &&
              event.nativeEvent.pointerType === "touch"))
        ) {
          touchClickTarget.current = undefined;
          return;
        }
        action();
      },
    };
  };
}
