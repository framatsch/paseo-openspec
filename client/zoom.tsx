// SPDX-License-Identifier: AGPL-3.0-or-later
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { type GestureResponderEvent, PanResponder, View } from "react-native";
import type { Theme } from "./styles";

const MIN_SCALE = 0.1;
const MAX_SCALE = 4;
const KEY_STEP = 1.25;
const PAN_STEP = 60;
const DRAG_SLOP = 4;
const FIT_MARGIN = 0.94;
/** Wheel sensitivity per pixel of deltaY; trackpad pinch (ctrlKey) sends small deltas. */
const WHEEL_SPEED = 0.0015;
const PINCH_WHEEL_SPEED = 0.01;

/** Screen point = scale * content point + offset. */
export interface View2D {
  scale: number;
  x: number;
  y: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function touchPair(e: GestureResponderEvent) {
  const t = e.nativeEvent.touches;
  if (!t || t.length < 2) return null;
  const [a, b] = [t[0], t[1]];
  return {
    distance: Math.max(1, Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY)),
    pageX: (a.pageX + b.pageX) / 2,
    pageY: (a.pageY + b.pageY) / 2,
  };
}

/** Web-only events. React Native's types lack them; react-native-web forwards them on View. */
interface WheelLike {
  deltaY: number;
  deltaMode?: number;
  ctrlKey?: boolean;
  pageX: number;
  pageY: number;
}
interface KeyLike {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  preventDefault?: () => void;
}

interface Props {
  contentWidth: number;
  contentHeight: number;
  /** Changing this re-fits the view (new data). */
  resetKey: string;
  theme: Theme;
  onScale?: (scale: number) => void;
  /**
   * Called when a drag starts at content point (x, y). Return a key to drag that item instead of
   * panning; return null to pan.
   */
  grab?: (x: number, y: number) => string | null;
  /** Dragged item moved by (dx, dy) content units since the drag started. */
  onDrag?: (key: string, dx: number, dy: number) => void;
  onDrop?: (key: string) => void;
  children: ReactNode;
}

/**
 * Fills its parent. Fit-to-view on load; mouse wheel, + / − / 0 and arrow keys on web/desktop;
 * drag to pan (or to move an item, see `grab`) and pinch to zoom on every platform. Taps still
 * reach the children: the responder only claims a gesture once it moves.
 */
export function ZoomCanvas({
  contentWidth,
  contentHeight,
  resetKey,
  theme,
  onScale,
  grab,
  onDrag,
  onDrop,
  children,
}: Props) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [view, setView] = useState<View2D>({ scale: 1, x: 0, y: 0 });
  const viewRef = useRef(view);
  viewRef.current = view;
  /** True once the user zoomed or panned; until then a resize re-fits. */
  const moved = useRef(false);
  const origin = useRef({ pageX: 0, pageY: 0 });
  const box = useRef<View>(null);
  // The responder is created once; read the latest callbacks through a ref.
  const handlers = useRef({ grab, onDrag, onDrop });
  handlers.current = { grab, onDrag, onDrop };

  const fitView = (w: number, h: number): View2D => {
    if (w <= 0 || h <= 0 || contentWidth <= 0 || contentHeight <= 0) return { scale: 1, x: 0, y: 0 };
    const scale = clamp(Math.min(w / contentWidth, h / contentHeight) * FIT_MARGIN, MIN_SCALE, MAX_SCALE);
    return { scale, x: (w - contentWidth * scale) / 2, y: (h - contentHeight * scale) / 2 };
  };

  // New data: fit again.
  useEffect(() => {
    moved.current = false;
    setView(fitView(size.width, size.height));
  }, [resetKey]);
  // Resize: fit again unless the user has moved the view.
  useEffect(() => {
    if (!moved.current) setView(fitView(size.width, size.height));
  }, [size.width, size.height]);
  useEffect(() => onScale?.(view.scale), [view.scale]);

  const update = (next: View2D) => {
    moved.current = true;
    setView(next);
  };

  /** Zoom by `factor` keeping the viewport point (px, py) fixed. */
  const zoomAt = (v: View2D, factor: number, px: number, py: number): View2D => {
    const scale = clamp(v.scale * factor, MIN_SCALE, MAX_SCALE);
    const k = scale / v.scale;
    return { scale, x: px - (px - v.x) * k, y: py - (py - v.y) * k };
  };

  const measureOrigin = () =>
    box.current?.measure((_x, _y, _w, _h, pageX, pageY) => {
      origin.current = { pageX, pageY };
    });

  const responder = useMemo(() => {
    let start: View2D = viewRef.current;
    let pinch: { distance: number; pageX: number; pageY: number; view: View2D } | null = null;
    let panBase = { dx: 0, dy: 0 };
    let dragging: string | null = null;
    const drop = () => {
      if (dragging) handlers.current.onDrop?.(dragging);
      dragging = null;
    };
    const claims = (_: GestureResponderEvent, g: { dx: number; dy: number; numberActiveTouches: number }) =>
      g.numberActiveTouches >= 2 || Math.abs(g.dx) > DRAG_SLOP || Math.abs(g.dy) > DRAG_SLOP;
    return PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: claims,
      onMoveShouldSetPanResponderCapture: claims,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e, g) => {
        start = viewRef.current;
        pinch = null;
        panBase = { dx: g.dx, dy: g.dy };
        // Where the finger/mouse went down, in content coordinates.
        const v = viewRef.current;
        const cx = (e.nativeEvent.pageX - g.dx - origin.current.pageX - v.x) / v.scale;
        const cy = (e.nativeEvent.pageY - g.dy - origin.current.pageY - v.y) / v.scale;
        dragging = g.numberActiveTouches >= 2 ? null : (handlers.current.grab?.(cx, cy) ?? null);
      },
      onPanResponderRelease: drop,
      onPanResponderTerminate: drop,
      onPanResponderMove: (e, g) => {
        if (dragging) {
          const scale = viewRef.current.scale;
          handlers.current.onDrag?.(dragging, g.dx / scale, g.dy / scale);
          return;
        }
        moved.current = true;
        const pair = touchPair(e);
        if (pair) {
          if (!pinch) pinch = { ...pair, view: viewRef.current };
          const px = pinch.pageX - origin.current.pageX;
          const py = pinch.pageY - origin.current.pageY;
          const zoomed = zoomAt(pinch.view, pair.distance / pinch.distance, px, py);
          setView({ ...zoomed, x: zoomed.x + pair.pageX - pinch.pageX, y: zoomed.y + pair.pageY - pinch.pageY });
          return;
        }
        if (pinch) {
          // Second finger lifted: continue panning from where the pinch left off.
          start = viewRef.current;
          panBase = { dx: g.dx, dy: g.dy };
          pinch = null;
        }
        setView({ ...start, x: start.x + g.dx - panBase.dx, y: start.y + g.dy - panBase.dy });
      },
    });
  }, []);

  const centre = () => ({ x: size.width / 2, y: size.height / 2 });
  const webProps = {
    focusable: true,
    onMouseEnter: measureOrigin,
    onWheel: (e: { nativeEvent: WheelLike } & WheelLike) => {
      // No preventDefault: React registers wheel listeners as passive. Nothing around the canvas
      // scrolls, so the default action is harmless.
      const w = e.nativeEvent ?? e;
      const lines = w.deltaMode === 1 ? 16 : 1; // Firefox may report lines
      const speed = w.ctrlKey ? PINCH_WHEEL_SPEED : WHEEL_SPEED;
      const factor = Math.exp(-w.deltaY * lines * speed);
      update(zoomAt(viewRef.current, factor, w.pageX - origin.current.pageX, w.pageY - origin.current.pageY));
    },
    onKeyDown: (e: { nativeEvent: KeyLike } & KeyLike) => {
      const k = e.nativeEvent ?? e;
      if (k.ctrlKey || k.metaKey || k.altKey) return;
      const v = viewRef.current;
      const c = centre();
      let next: View2D | null = null;
      if (k.key === "+" || k.key === "=") next = zoomAt(v, KEY_STEP, c.x, c.y);
      else if (k.key === "-" || k.key === "_") next = zoomAt(v, 1 / KEY_STEP, c.x, c.y);
      else if (k.key === "0") {
        moved.current = false;
        setView(fitView(size.width, size.height));
        e.preventDefault?.();
        return;
      } else if (k.key === "ArrowLeft") next = { ...v, x: v.x + PAN_STEP };
      else if (k.key === "ArrowRight") next = { ...v, x: v.x - PAN_STEP };
      else if (k.key === "ArrowUp") next = { ...v, y: v.y + PAN_STEP };
      else if (k.key === "ArrowDown") next = { ...v, y: v.y - PAN_STEP };
      if (!next) return;
      e.preventDefault?.();
      update(next);
    },
  } as object;

  return (
    <View
      ref={box}
      accessibilityLabel="Graph canvas. Plus and minus zoom, 0 fits, arrow keys pan."
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        setSize({ width, height });
        measureOrigin();
      }}
      onTouchStart={measureOrigin}
      style={{
        flex: 1,
        overflow: "hidden",
        borderRadius: 6,
        borderWidth: 1,
        borderColor: theme.colors.border,
        backgroundColor: theme.colors.surface0,
      }}
      {...webProps}
      {...responder.panHandlers}
    >
      <View
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: contentWidth,
          height: contentHeight,
          // RN scales around the centre; shift so the mapping is screen = scale * p + (x, y).
          transform: [
            { translateX: view.x - ((1 - view.scale) * contentWidth) / 2 },
            { translateY: view.y - ((1 - view.scale) * contentHeight) / 2 },
            { scale: view.scale },
          ],
        }}
      >
        {children}
      </View>
    </View>
  );
}
