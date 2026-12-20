"use client";

import { useRef, useState } from "react";
import { inputClass, primaryButton } from "@/components/ui";

/** The customer signs with a finger or mouse; the drawing is sent as a PNG. */
export function SignaturePad({ jobId, action }: { jobId: string; action: (data: FormData) => Promise<void> }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [image, setImage] = useState("");

  function point(e: React.PointerEvent<HTMLCanvasElement>) {
    const el = canvas.current!;
    const box = el.getBoundingClientRect();
    return [(e.clientX - box.left) * (el.width / box.width), (e.clientY - box.top) * (el.height / box.height)] as const;
  }

  function start(e: React.PointerEvent<HTMLCanvasElement>) {
    drawing.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    const ctx = canvas.current!.getContext("2d")!;
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.strokeStyle = "#111";
    ctx.beginPath();
    ctx.moveTo(...point(e));
  }

  function move(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current) return;
    const ctx = canvas.current!.getContext("2d")!;
    ctx.lineTo(...point(e));
    ctx.stroke();
  }

  function end() {
    if (!drawing.current) return;
    drawing.current = false;
    setImage(canvas.current!.toDataURL("image/png"));
  }

  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="jobId" value={jobId} />
      <input type="hidden" name="image" value={image} />
      <canvas
        ref={canvas}
        width={600}
        height={200}
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        aria-label="Signature area"
        className="w-full touch-none rounded-lg border border-dashed border-neutral-400 bg-white"
      />
      <input name="signer" required minLength={2} placeholder="Customer's name" aria-label="Customer's name" className={inputClass} />
      <div className="flex gap-3">
        <button disabled={!image} className={primaryButton}>Save signature</button>
        <button
          type="button"
          onClick={() => {
            canvas.current!.getContext("2d")!.clearRect(0, 0, 600, 200);
            setImage("");
          }}
          className="text-sm underline"
        >
          Clear
        </button>
      </div>
    </form>
  );
}
