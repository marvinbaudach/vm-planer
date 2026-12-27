/**
 * The four handlers that highlight a detected entry while the pointer or the focus is on its
 * list row or its marker, and clear it again when they leave.
 */
export function highlightHandlers(
  id: string,
  onHighlight: (id: string | null) => void,
): {
  readonly onPointerEnter: () => void;
  readonly onPointerLeave: () => void;
  readonly onFocus: () => void;
  readonly onBlur: () => void;
} {
  const on = (): void => {
    onHighlight(id);
  };
  const off = (): void => {
    onHighlight(null);
  };
  return {
    onPointerEnter: on,
    onPointerLeave: off,
    onFocus: on,
    onBlur: off,
  };
}
