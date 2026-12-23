import { useEffect, useState } from "preact/hooks";
import { browser } from "wxt/browser";
import { PROVIDER_FOR, PROVIDER_NAMES, infoLine, type Info } from "../core/info";
import type { Item, List } from "../core/schema";
import { send } from "../messaging/client";
import type { Actions } from "./App";

type Search =
  | { status: "idle" }
  | { status: "searching" }
  | { status: "results"; candidates: Info[] }
  | { status: "error"; error: string };

/**
 * The details looked up for an item: what was chosen, or a way to look it up. Looking up
 * sends the item's title to the list's service, so it happens only when asked for.
 */
export function DetailsField({
  item,
  list,
  cover,
  actions,
}: {
  item: Item;
  list: List | undefined;
  cover: string | undefined;
  actions: Actions;
}) {
  const [search, setSearch] = useState<Search>({ status: "idle" });
  const provider = list?.kind ? PROVIDER_FOR[list.kind] : undefined;
  const info = item.info;

  // A search belongs to one service: start over when the list's kind changes.
  useEffect(() => {
    setSearch({ status: "idle" });
  }, [provider]);

  async function find() {
    setSearch({ status: "searching" });
    const response = await send({ type: "lookup", itemId: item.id });
    setSearch(
      response.ok
        ? { status: "results", candidates: response.candidates }
        : { status: "error", error: response.error },
    );
  }

  async function choose(choice: Info | null) {
    setSearch({ status: "idle" });
    await actions.choose(item.id, choice);
  }

  return (
    <div class="editor__field details">
      <span class="editor__label">Details</span>

      {info && search.status === "idle" && (
        <div class="details__chosen">
          {cover ? <img class="details__cover" src={cover} alt="" /> : null}
          <div class="details__text">
            <a href={info.url} target="_blank" rel="noopener noreferrer">
              {info.title}
            </a>
            <span class="sub">{infoLine(info)}</span>
            <span class="sub">From {PROVIDER_NAMES[info.provider]}</span>
            <span class="details__buttons">
              {provider && (
                <button type="button" class="mini" onClick={() => void find()}>
                  Change
                </button>
              )}
              <button type="button" class="mini" onClick={() => void choose(null)}>
                Remove
              </button>
            </span>
          </div>
        </div>
      )}

      {!info && search.status === "idle" && provider && (
        <div>
          <button type="button" class="mini" onClick={() => void find()}>
            Find details on {PROVIDER_NAMES[provider]}
          </button>
          <span class="sub"> Sends the title to {PROVIDER_NAMES[provider]}.</span>
        </div>
      )}

      {!info && search.status === "idle" && !provider && (
        <p class="sub">
          To look up items in “{list?.name}”, choose what the list holds in{" "}
          <button
            type="button"
            class="link"
            onClick={() => {
              void browser.runtime.openOptionsPage();
            }}
          >
            settings
          </button>
          .
        </p>
      )}

      {search.status === "searching" && (
        <p class="sub" aria-live="polite">
          Searching {provider ? PROVIDER_NAMES[provider] : ""}…
        </p>
      )}

      {search.status === "error" && (
        <p class="status status--error" role="alert">
          {search.error}{" "}
          <button type="button" class="link" onClick={() => void find()}>
            Try again
          </button>
        </p>
      )}

      {search.status === "results" && (
        <div class="candidates">
          {search.candidates.length === 0 && <p class="sub">Nothing found for “{item.title}”.</p>}
          <ul aria-label="Matches">
            {search.candidates.map((candidate) => (
              <li key={candidate.id}>
                <button
                  type="button"
                  class="candidate"
                  aria-pressed={info?.id === candidate.id}
                  onClick={() => void choose(candidate)}
                >
                  {candidate.cover ? (
                    <img
                      class="candidate__cover"
                      src={candidate.cover}
                      alt=""
                      loading="lazy"
                      referrerpolicy="no-referrer"
                    />
                  ) : (
                    <span class="candidate__cover" aria-hidden="true" />
                  )}
                  <span class="candidate__text">
                    <span class="candidate__title">{candidate.title}</span>
                    <span class="sub">{infoLine(candidate)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            class="mini"
            onClick={() => {
              setSearch({ status: "idle" });
            }}
          >
            {search.candidates.length ? "None of these" : "Close"}
          </button>
        </div>
      )}
    </div>
  );
}
