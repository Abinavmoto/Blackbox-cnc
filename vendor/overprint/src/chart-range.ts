import { createRenderEffect } from "solid-js";
// Browsers clamp the value to the old maximum if reactive writes arrive out of order.
export function bindRange(
  input: HTMLInputElement,
  max: () => number,
  value: () => number,
) {
  createRenderEffect(() => {
    input.max = String(max());
    input.value = String(value());
  });
}
