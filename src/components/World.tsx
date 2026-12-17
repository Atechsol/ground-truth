import { useEffect, useRef, type MutableRefObject } from "react";
import type { Programme } from "@shared/schemas";
import { WorldScene } from "../world/scene";

interface Props {
  programme: Programme;
  selected: string | null;
  sceneRef: MutableRefObject<WorldScene | null>;
  onSelect: (id: string | null) => void;
  onInbox: () => void;
  onGuideScreen?: (x: number, y: number) => void;
}

export function World({ programme, selected, sceneRef, onSelect, onInbox, onGuideScreen }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const handlers = useRef({ onSelect, onInbox, onGuideScreen });
  handlers.current = { onSelect, onInbox, onGuideScreen };

  useEffect(() => {
    const scene = new WorldScene(canvas.current!, labels.current!, {
      onSelect: (id) => handlers.current.onSelect(id),
      onInbox: () => handlers.current.onInbox(),
      onGuideScreen: (x, y) => handlers.current.onGuideScreen?.(x, y),
    });
    sceneRef.current = scene;
    return () => { scene.dispose(); sceneRef.current = null; };
  }, [sceneRef]);

  useEffect(() => { sceneRef.current?.setProgramme(programme); }, [programme, sceneRef]);
  useEffect(() => { sceneRef.current?.select(selected); }, [selected, sceneRef]);

  return (
    <>
      <canvas ref={canvas} aria-label="Isometric map of the reading centres. Select a building for details, or the Inbox to add data." />
      <div ref={labels} className="labels" />
    </>
  );
}
