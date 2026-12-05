/**
 * Mutable high-frequency pointer state read inside requestAnimationFrame / useFrame
 * without triggering React re-renders.
 */
export const cursorState = {
  clientX: 0,
  clientY: 0,
  /** Normalized device coordinates in [-1, 1] */
  ndcX: 0,
  ndcY: 0,
  active: false,
  isTouch: false,
};
