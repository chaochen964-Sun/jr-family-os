"use client";
import { useEffect, useRef, useState } from "react";
import { mountAtelierMotion, type MotionState } from "../lib/atelier-motion";

export function AtelierMotionControl() {
  const control = useRef<ReturnType<typeof mountAtelierMotion> | null>(null);
  const anchor = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<MotionState | null>(null);
  useEffect(() => {
    const painting = anchor.current?.closest("header")?.querySelector<HTMLElement>(".atelier-painting");
    if (!painting) return;
    const mounted = mountAtelierMotion(painting, setState); control.current = mounted;
    return () => { mounted.dispose(); control.current = null; };
  }, []);
  return <div className="atelier-motion-control" ref={anchor}>
    <button type="button" disabled={!state || state.reduced} onClick={() => control.current?.toggle()}>
      {state?.reduced ? "动效已随系统关闭" : state?.enabled ? "关闭动效" : "开启动效"}
    </button>
    <small role="status">{!state ? "正在准备画面动效" : state.reduced ? "遵循系统的减少动态效果设置" : `${state.enabled ? "动效已开启" : "动效已关闭"} · ${state.saved ? "仅此设备" : "仅本次生效，浏览器未能记住设置"}`}</small>
  </div>;
}
