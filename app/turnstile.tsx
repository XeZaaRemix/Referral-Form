"use client";

import { useEffect, useRef, useState } from "react";

type TurnstileApi = {
  render: (container: HTMLElement, options: Record<string, unknown>) => string;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
};
declare global {
  interface Window { turnstile?: TurnstileApi }
}

const scriptUrl = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
export const turnstileSiteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";
let loading: Promise<TurnstileApi> | undefined;

function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = scriptUrl;
    script.async = true;
    script.onload = () => window.turnstile ? resolve(window.turnstile) : reject(new Error("Turnstile unavailable"));
    script.onerror = () => {
      loading = undefined;
      script.remove();
      reject(new Error("Turnstile unavailable"));
    };
    document.head.appendChild(script);
  });
  return loading;
}

/**
 * Cloudflare Turnstile widget. It adds a hidden `turnstile_token` field to the surrounding form.
 * A token can be used once, so the widget resets whenever `resetKey` changes.
 */
export function Turnstile({ resetKey }: { resetKey: number }) {
  const container = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    loadTurnstile().then((api) => {
      if (!active || !container.current) return;
      widget.current = api.render(container.current, {
        sitekey: turnstileSiteKey,
        action: "referral",
        language: "th",
        "response-field-name": "turnstile_token",
        "error-callback": () => setFailed(true),
        callback: () => setFailed(false),
      });
    }).catch(() => active && setFailed(true));
    return () => {
      active = false;
      if (widget.current) window.turnstile?.remove(widget.current);
      widget.current = null;
    };
  }, []);

  useEffect(() => {
    if (resetKey && widget.current) window.turnstile?.reset(widget.current);
  }, [resetKey]);

  return <div className="turnstile">
    <div ref={container} />
    {failed && <small className="field-error" role="alert">โหลดระบบยืนยันไม่สำเร็จ กรุณาโหลดหน้าใหม่ หรือติดต่อโรงพยาบาลโดยตรง</small>}
  </div>;
}
