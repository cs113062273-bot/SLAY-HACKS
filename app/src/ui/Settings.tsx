import { useRef, useState } from 'react';

function load(): { openalex?: string; s2?: string } {
  try {
    return JSON.parse(localStorage.getItem('veracite-keys') ?? '{}');
  } catch {
    return {};
  }
}

export function SettingsButton() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [keys, setKeys] = useState(load);

  function save() {
    try {
      localStorage.setItem('veracite-keys', JSON.stringify(keys));
    } catch {
      /* Storage can be disabled by the browser. */
    }
    dialog.current?.close();
  }

  return (
    <>
      <button className="btn ghost" onClick={() => { setKeys(load()); dialog.current?.showModal(); }}>Settings</button>
      <dialog className="dialog" ref={dialog} aria-labelledby="settings-h">
        <form onSubmit={(event) => { event.preventDefault(); save(); }}>
          <h2 id="settings-h">Scholarly index keys</h2>
          <p>Optional OpenAlex and Semantic Scholar keys can reduce rate limits. Keys are saved in this browser.</p>
          <label htmlFor="k-oa">OpenAlex API key</label>
          <input id="k-oa" name="openalex" type="password" autoComplete="off" value={keys.openalex ?? ''} onChange={(event) => setKeys({ ...keys, openalex: event.target.value.trim() })} />
          <label htmlFor="k-s2">Semantic Scholar API key</label>
          <input id="k-s2" name="semanticscholar" type="password" autoComplete="off" value={keys.s2 ?? ''} onChange={(event) => setKeys({ ...keys, s2: event.target.value.trim() })} />
          <div className="actions">
            <button type="button" className="btn ghost" onClick={() => dialog.current?.close()}>Cancel</button>
            <button className="btn primary" type="submit">Save keys</button>
          </div>
        </form>
      </dialog>
    </>
  );
}
