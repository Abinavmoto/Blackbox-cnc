import { createSignal, Show, type JSX } from "solid-js";

export const chartNumber = /* @__PURE__ */ new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 3,
});

export function ChartData(p: { unit: string; children: JSX.Element }) {
  // Keep the native disclosure and preserve table scroll position on reopen.
  const [opened, setOpened] = createSignal(false);
  return (
    <details onToggle={(e) => e.currentTarget.open && setOpened(true)}>
      <summary>Data table · {p.unit}</summary>
      <Show when={opened()}>{p.children}</Show>
    </details>
  );
}
