"use client";
import { useEffect, useRef, useState } from "react";

type Version = { id?: string; revision: number };
export function DraftSync({ initial, save, paused, onCreated, shop = false }: {
  initial: Version;
  save: (data: FormData) => Promise<Version | null>;
  paused: boolean;
  shop?: boolean;
  onCreated?: (id: string) => void;
}) {
  const marker = useRef<HTMLParagraphElement>(null);
  const [version, setVersion] = useState(initial);
  const [message, setMessage] = useState("Changes save automatically. Wait for confirmation before leaving.");
  const created = useRef(onCreated);
  useEffect(() => { created.current = onCreated; }, [onCreated]);
  const busy = useRef(false);
  const dirty = useRef(false);
  const failed = useRef(false);
  useEffect(() => {
    const form = marker.current?.closest("form");
    if (!form) return;
    let timer: ReturnType<typeof setTimeout>;
    function schedule() {
      dirty.current = true;
      if (failed.current || busy.current || paused) return;
      setMessage("Unsaved changes…");
      clearTimeout(timer);
      timer = setTimeout(async () => {
        if (!form || busy.current) return;
        busy.current = true;
        dirty.current = false;
        setMessage("Saving draft…");
        try {
          const data = new FormData(form);
          for (const [key, value] of data) {
            if (typeof value !== "string" || key.startsWith("$ACTION")) data.delete(key);
          }
          const next = await save(data);
          if (!next) throw new Error();
          setVersion(next);
          if (!form.isConnected) return;
          if (!version.id && next.id) created.current?.(next.id);
          setMessage(dirty.current ? "Unsaved changes…" : "Draft saved. You can resume on another device.");
        } catch {
          failed.current = true;
          setMessage("Couldn’t confirm this save. Keep this tab open and compare your saved drafts before retrying.");
        } finally {
          busy.current = false;
        }
      }, 900);
    }
    function submit(event: Event) {
      if (event.defaultPrevented) return;
      if (busy.current || failed.current) {
        event.preventDefault();
        event.stopPropagation();
        if (busy.current) setMessage("Saving draft… Please try again when saved.");
      } else {
        clearTimeout(timer);
        dirty.current = false;
      }
    }
    function leave(event: BeforeUnloadEvent) {
      if (dirty.current || busy.current || failed.current) event.preventDefault();
    }
    if (dirty.current) schedule();
    form.addEventListener("input", schedule);
    form.addEventListener("submit", submit, true);
    window.addEventListener("beforeunload", leave);
    const observer = new MutationObserver(records => {
      const assets = 'input[name="image_urls"],input[name="logo_url"],input[name="draft_step"]';
      if (records.some(r => [r.target, ...r.addedNodes, ...r.removedNodes].some(node =>
        node instanceof Element && (node.matches(assets) || (node !== r.target && node.querySelector(assets)))))) schedule();
    });
    observer.observe(form, {subtree:true, childList:true, attributes:true, attributeFilter:["value"]});
    return () => {
      observer.disconnect();
      clearTimeout(timer);
      form.removeEventListener("input", schedule);
      form.removeEventListener("submit", submit, true);
      window.removeEventListener("beforeunload", leave);
    };
  }, [paused, save, version]);
  return <>
    <p ref={marker} role="status" className="muted-small">{message}</p>
    {shop ? <input type="hidden" name="shop_revision" value={version.revision}/> :
      version.id && <><input type="hidden" name="working_id" value={version.id}/>
        <input type="hidden" name="working_version" value={version.revision}/></>}
  </>;
}
