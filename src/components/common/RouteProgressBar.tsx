import { useEffect, useState } from "react";
import { useRouter } from "next/router";

export default function RouteProgressBar() {
  const router = useRouter();
  const [progress, setProgress] = useState(0);
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    let timer: NodeJS.Timeout | null = null;
    let fadeTimer: NodeJS.Timeout | null = null;

    function handleStart(url: string) {
      if (url === router.asPath) return;
      if (fadeTimer) clearTimeout(fadeTimer);
      if (timer) clearInterval(timer);

      setIsVisible(true);
      setProgress(15);

      // Smooth realistic progress progression
      timer = setInterval(() => {
        setProgress((prev) => {
          if (prev < 40) return prev + 12;
          if (prev < 75) return prev + 6;
          if (prev < 90) return prev + 2;
          return prev;
        });
      }, 120);
    }

    function handleComplete() {
      if (timer) clearInterval(timer);
      setProgress(100);

      fadeTimer = setTimeout(() => {
        setIsVisible(false);
        setTimeout(() => setProgress(0), 200);
      }, 250);
    }

    router.events.on("routeChangeStart", handleStart);
    router.events.on("routeChangeComplete", handleComplete);
    router.events.on("routeChangeError", handleComplete);

    return () => {
      if (timer) clearInterval(timer);
      if (fadeTimer) clearTimeout(fadeTimer);
      router.events.off("routeChangeStart", handleStart);
      router.events.off("routeChangeComplete", handleComplete);
      router.events.off("routeChangeError", handleComplete);
    };
  }, [router]);

  if (!isVisible && progress === 0) return null;

  return (
    <div
      aria-hidden="true"
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        height: "3px",
        zIndex: 999999,
        pointerEvents: "none",
        background: "transparent",
        opacity: isVisible ? 1 : 0,
        transition: "opacity 0.25s ease-out",
      }}
    >
      <div
        style={{
          width: `${progress}%`,
          height: "100%",
          background: "linear-gradient(90deg, #0f766e 0%, #14b8a6 50%, #2dd4bf 100%)",
          boxShadow: "0 0 12px rgba(20, 184, 166, 0.8), 0 0 6px rgba(15, 118, 110, 0.6)",
          transition: progress === 100 ? "width 0.15s ease-out" : "width 0.22s cubic-bezier(0.1, 0.05, 0.2, 1)",
          position: "relative",
        }}
      >
        {/* Glow head indicator */}
        <div
          style={{
            position: "absolute",
            right: 0,
            top: "-2px",
            width: "60px",
            height: "7px",
            background: "radial-gradient(ellipse at center, #5eead4 0%, rgba(94, 234, 212, 0) 70%)",
            opacity: 0.85,
          }}
        />
      </div>
    </div>
  );
}
