"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle, QrCode, WarningCircle } from "@phosphor-icons/react";

export type ScanAnswer = { ok: boolean; message: string };

type Reader = (video: HTMLVideoElement) => Promise<string | null>;

/** The phone's own QR reader where the browser has one (Android), otherwise a small library that works everywhere, iPhone included. */
async function makeReader(): Promise<Reader> {
  type Detector = { detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]> };
  type DetectorClass = { new (options: { formats: string[] }): Detector; getSupportedFormats(): Promise<string[]> };
  const Native = (window as unknown as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
  if (Native && (await Native.getSupportedFormats().catch(() => [] as string[])).includes("qr_code")) {
    const detector = new Native({ formats: ["qr_code"] });
    return async (video) => (await detector.detect(video))[0]?.rawValue ?? null;
  }
  const jsQR = (await import("jsqr")).default;
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  return async (video) => {
    const scale = Math.min(1, 720 / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const image = context.getImageData(0, 0, canvas.width, canvas.height);
    return jsQR(image.data, image.width, image.height, { inversionAttempts: "dontInvert" })?.data || null;
  };
}

function cameraProblem(err: unknown, instead: string): string {
  const name = err instanceof Error ? err.name : "";
  if (name === "NotAllowedError") return `The camera is blocked. Allow it for this site in your browser's settings, or ${instead}.`;
  if (name === "NotFoundError") return `No camera was found. You can ${instead}.`;
  return `The camera couldn't be opened. Close other apps that use it and try again, or ${instead}.`;
}

/**
 * A button that opens the camera and reads QR labels one after another until
 * "Done" is pressed. `onScan` says what each label meant; its answer is shown
 * over the picture. The same label is read again only after it left the view.
 * `once` closes the camera after the first label.
 */
export function CameraScan({
  label = "Scan with camera",
  onScan,
  once = false,
  className = "btn-secondary min-h-[44px]",
  hint = "Point the camera at the QR code on a label.",
  instead = "type the stock number instead",
}: {
  label?: string;
  onScan: (text: string) => ScanAnswer;
  once?: boolean;
  className?: string;
  /** What to point it at. */
  hint?: string;
  /** What to do when the camera doesn't open. */
  instead?: string;
}) {
  const [open, setOpen] = useState(false);
  const [answer, setAnswer] = useState<(ScanAnswer & { at: number }) | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const onScanRef = useRef(onScan);
  const insteadRef = useRef(instead);
  useEffect(() => {
    onScanRef.current = onScan;
    insteadRef.current = instead;
  });

  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current;
    dialog?.showModal();
    setAnswer(null);
    setProblem(null);
    let stopped = false;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;

    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("no camera support");
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } } });
        const video = videoRef.current;
        if (stopped || !video) return stream.getTracks().forEach((t) => t.stop());
        video.srcObject = stream;
        await video.play();
        const read = await makeReader();
        let inView = { text: "", at: 0 };
        const look = async () => {
          if (stopped) return;
          const text = video.readyState >= 2 && video.videoWidth > 0 ? await read(video).catch(() => null) : null;
          if (stopped) return;
          const now = Date.now();
          if (text) {
            const repeat = text === inView.text && now - inView.at < 1500;
            inView = { text, at: now };
            if (!repeat) {
              const result = onScanRef.current(text);
              navigator.vibrate?.(result.ok ? 40 : [40, 60, 40]);
              setAnswer({ ...result, at: now });
              if (once) return close();
            }
          }
          timer = setTimeout(look, 120);
        };
        look();
      } catch (err) {
        if (!stopped) setProblem(cameraProblem(err, insteadRef.current));
      }
    })();

    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
      dialog?.close();
    };
  }, [open, once, close]);

  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        <QrCode size={18} aria-hidden="true" />
        {label}
      </button>
      {open && (
        <dialog
          ref={dialogRef}
          onCancel={(e) => {
            e.preventDefault();
            close();
          }}
          aria-label={label}
          className="!m-0 h-dvh max-h-none w-screen max-w-none bg-black p-0 text-white"
        >
          <div className="flex h-full flex-col">
            <div className="relative min-h-0 flex-1">
              <video ref={videoRef} muted playsInline className="h-full w-full object-cover" />
              {!problem && <div aria-hidden="true" className="absolute left-1/2 top-1/2 h-56 w-56 -translate-x-1/2 -translate-y-1/2 rounded-3xl border-4 border-white/80" />}
            </div>
            <div className="space-y-3 bg-ink-950 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4">
              <div role="status" className="min-h-[3.5rem]">
                {problem ? (
                  <p className="text-base">{problem}</p>
                ) : answer ? (
                  <p key={answer.at} className="flex items-start gap-2 text-base font-medium">
                    {answer.ok ? (
                      <CheckCircle size={22} weight="fill" className="mt-0.5 shrink-0 text-emerald-400" aria-hidden="true" />
                    ) : (
                      <WarningCircle size={22} weight="fill" className="mt-0.5 shrink-0 text-amber-400" aria-hidden="true" />
                    )}
                    <span>{answer.message}</span>
                  </p>
                ) : (
                  <p className="text-base text-white/80">{hint}</p>
                )}
              </div>
              <button type="button" onClick={close} className="min-h-[48px] w-full rounded-lg bg-white px-4 text-base font-semibold text-ink-900">
                Done
              </button>
            </div>
          </div>
        </dialog>
      )}
    </>
  );
}
