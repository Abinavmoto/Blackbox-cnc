import { createEffect, createSignal, For, onCleanup, Show } from "solid-js";
import { Button, Icon } from "./core.js";

export type ChatMessage = {
  role: "user" | "agent" | "system";
  author: string;
  text: string;
  time?: string;
};

export function ChatTranscript(p: {
  label: string;
  messages: readonly ChatMessage[];
  pending?: boolean;
}) {
  let log!: HTMLDivElement;
  let following = true;
  createEffect(() => {
    const latest = p.messages.at(-1);
    if (!following && latest?.role !== "user") return;
    // Read the scroll range after layout. A microtask here forces the entire
    // page to lay out while other components are still mounting.
    const observer = new ResizeObserver(() => {
      observer.disconnect();
      if (following || latest?.role === "user")
        log.scrollTop = log.scrollHeight;
    });
    observer.observe(log);
    onCleanup(() => observer.disconnect());
  });
  return (
    <div class="op-conversation">
      <div
        ref={log}
        onScroll={() => {
          following = log.scrollHeight - log.clientHeight - log.scrollTop < 4;
        }}
        role="log"
        aria-label={p.label}
        aria-relevant="additions"
        class="op-chat-log"
        tabIndex={0}
      >
        <For each={p.messages} fallback={<p>Start a conversation.</p>}>
          {(message) => (
            <article class="op-message" data-role={message.role}>
              <header>
                <b>{message.author}</b>
                <span class="op-meta">{message.role}</span>
                <Show when={message.time}>
                  <small>{message.time}</small>
                </Show>
              </header>
              <p>{message.text}</p>
            </article>
          )}
        </For>
      </div>
      <div role="status" class="op-chat-status">
        {p.pending ? "Preparing a reply…" : ""}
      </div>
    </div>
  );
}

export function ChatComposer(p: {
  label: string;
  placeholder?: string;
  suggestions?: readonly string[];
  onSend: (text: string) => void | boolean;
  pending?: boolean;
  onStop?: () => void;
}) {
  const [draft, setDraft] = createSignal("");
  let input!: HTMLTextAreaElement;
  function send() {
    const text = draft().trim();
    if (!text || p.pending) return;
    if (p.onSend(text) !== false) setDraft("");
    input.focus({ preventScroll: true });
  }
  return (
    <form
      class="op-composer"
      aria-label={p.label}
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <Show when={p.suggestions?.length}>
        <div class="op-row">
          <For each={p.suggestions}>
            {(s) => (
              <Button
                onClick={() => {
                  setDraft(s);
                  input.focus();
                }}
              >
                {s}
              </Button>
            )}
          </For>
        </div>
      </Show>
      <label>
        <span class="op-meta">{p.label}</span>
        <textarea
          ref={input}
          rows={3}
          class="op-input"
          placeholder={p.placeholder}
          value={draft()}
          onInput={(e) => setDraft(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
              e.preventDefault();
              if (!e.repeat) send();
            }
          }}
        />
      </label>
      <div class="op-composer-actions">
        <small>Shift + Enter for a new line</small>
        <Show
          when={p.pending && p.onStop}
          fallback={
            <Button
              type="submit"
              tone="primary"
              disabled={!draft().trim()}
              pending={p.pending}
            >
              Send <Icon name="arrow" />
            </Button>
          }
        >
          <Button
            onClick={() => {
              p.onStop?.();
              input.focus();
            }}
          >
            Stop
          </Button>
        </Show>
      </div>
    </form>
  );
}
export type ToolState = "running" | "waiting" | "done" | "stopped" | "error";
export function ToolCall(p: {
  name: string;
  state: ToolState;
  input: string;
  output?: string;
  onRetry?: () => void;
}) {
  return (
    <div class="op-tool" data-state={p.state}>
      <details>
        <summary>
          <strong>{p.name}</strong>{" "}
          <span class="op-meta" role="status">
            {p.state}
          </span>
        </summary>
        <dl>
          <dt>Input</dt>
          <dd>{p.input}</dd>
          <dt>Output</dt>
          <dd>{p.output ?? "No output yet"}</dd>
        </dl>
      </details>
      <Show when={p.state === "error" && p.onRetry}>
        <Button onClick={() => p.onRetry?.()}>Retry</Button>
      </Show>
    </div>
  );
}

export type Decision = "approved" | "declined";
export function ApprovalPrompt(p: {
  label: string;
  detail: string;
  decision?: Decision;
  pending?: boolean;
  onDecide: (choice: Decision) => void;
}) {
  let region!: HTMLDivElement;
  function choose(choice: Decision) {
    if (p.decision || p.pending) return;
    p.onDecide(choice);
    if (region.isConnected) region.focus({ preventScroll: true });
  }
  return (
    <div
      ref={region}
      class="op-approval"
      role="group"
      aria-label={p.label}
      tabIndex={-1}
    >
      <strong>{p.label}</strong>
      <p>{p.detail}</p>
      <div role="status" class="op-meta">
        {p.decision ??
          (p.pending ? "Saving decision…" : "Waiting for approval")}
      </div>
      <Show when={!p.decision}>
        <div class="op-row">
          <Button disabled={p.pending} onClick={() => choose("declined")}>
            Decline
          </Button>
          <Button
            tone="primary"
            disabled={p.pending}
            onClick={() => choose("approved")}
          >
            Approve once
          </Button>
        </div>
      </Show>
    </div>
  );
}
