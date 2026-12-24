import type { InputHTMLAttributes } from "react";
import styles from "./Input.module.css";

export type InputSurface = "elevated" | "recessed";
export type InputAccent = "brand" | "tool";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  mono?: boolean;
  surface?: InputSurface;
  accent?: InputAccent;
}

export function Input({
  mono = false,
  surface = "elevated",
  accent = "tool",
  className = "",
  ...rest
}: InputProps) {
  return (
    <input
      className={[
        styles.input,
        surface === "recessed" ? styles.recessed : styles.elevated,
        accent === "brand" ? styles.accentBrand : styles.accentTool,
        mono ? styles.mono : "",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...rest}
    />
  );
}
