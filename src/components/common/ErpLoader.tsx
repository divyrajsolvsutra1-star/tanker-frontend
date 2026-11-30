import React from "react";

interface ErpLoaderProps {
  size?: "sm" | "md" | "lg";
  message?: string;
  /**
   * "block" (default) and "table" render on a transparent background so the
   * spinner sits directly on whatever surface is behind it, never inside a
   * second card. "card" is kept as an alias of "block" for older call sites.
   */
  variant?: "inline" | "block" | "card" | "fullscreen" | "table";
  className?: string;
}

export default function ErpLoader({
  size = "md",
  message = "Loading...",
  variant = "block",
  className = "",
}: ErpLoaderProps) {
  const pixelSizes = {
    sm: 22,
    md: 36,
    lg: 48,
  };

  const px = pixelSizes[size];

  const spinner = (
    <div
      className="erp-loader-spinner"
      style={{
        width: `${px}px`,
        height: `${px}px`,
        borderRadius: "50%",
        border: `${size === "sm" ? 2.5 : size === "md" ? 3.5 : 4}px solid rgba(15, 118, 110, 0.14)`,
        borderTopColor: "#0f766e",
        borderRightColor: "#14b8a6",
        animation: "erp-spin 0.7s linear infinite",
        flexShrink: 0,
      }}
      aria-hidden="true"
    />
  );

  if (variant === "inline") {
    return (
      <span
        className={`erp-loader erp-loader--inline ${className}`}
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: "8px",
          color: "#64748b",
          fontSize: size === "sm" ? "12px" : "13px",
        }}
        role="status"
      >
        {spinner}
        {message && <span>{message}</span>}
      </span>
    );
  }

  if (variant === "fullscreen") {
    return (
      <div
        className={`erp-loader erp-loader--fullscreen ${className}`}
        style={{
          position: "fixed",
          inset: 0,
          background: "rgba(248, 250, 252, 0.72)",
          backdropFilter: "blur(3px)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: "12px",
          zIndex: 99999,
        }}
        role="status"
      >
        {spinner}
        {message && (
          <span style={{ color: "#334155", fontSize: "13.5px", fontWeight: 600 }}>
            {message}
          </span>
        )}
      </div>
    );
  }

  // Transparent background, rounded spinner only - never a nested card.
  return (
    <div
      className={`erp-loader ${className}`}
      style={{
        padding: size === "lg" ? "48px 16px" : size === "sm" ? "18px 8px" : "36px 16px",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: "12px",
        width: "100%",
        textAlign: "center",
        background: "transparent",
        border: "none",
        boxShadow: "none",
      }}
      role="status"
    >
      {spinner}
      {message && (
        <span style={{ fontSize: "12.5px", color: "#94a3b8", fontWeight: 500 }}>
          {message}
        </span>
      )}
    </div>
  );
}
