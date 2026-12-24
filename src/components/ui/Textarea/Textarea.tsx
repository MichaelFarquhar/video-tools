import type { TextareaHTMLAttributes } from "react";
import styles from "./Textarea.module.css";

export type TextareaSurface = "elevated" | "recessed";
export type TextareaAccent = "brand" | "tool";

export interface TextareaProps
  extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  surface?: TextareaSurface;
  accent?: TextareaAccent;
}

export function Textarea({
  surface = "elevated",
  accent = "tool",
  className = "",
  ...rest
}: TextareaProps) {
  return (
    <textarea
      className={[
        styles.textarea,
        surface === "recessed" ? styles.recessed : styles.elevated,
        accent === "brand" ? styles.accentBrand : styles.accentTool,
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...rest}
    />
  );
}
