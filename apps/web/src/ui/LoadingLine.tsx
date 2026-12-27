import styles from "./LoadingLine.module.css";

type Props = {
  label: string | null;
};

/** The model-loading progress line, top-left of the scene; nothing when there is none. */
export function LoadingLine({ label }: Props) {
  if (label === null) return null;
  return (
    <p className={styles["line"]} role="status">
      {label}
    </p>
  );
}
