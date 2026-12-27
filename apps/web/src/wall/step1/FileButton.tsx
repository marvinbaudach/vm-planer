import { useRef, type ReactElement } from "react";

type Props = {
  readonly label: string;
  readonly className: string;
  readonly disabled?: boolean;
  readonly onFile: (file: File) => void;
};

/** A button that opens the file dialog for one JPEG or PNG. */
export function FileButton({
  label,
  className,
  disabled = false,
  onFile,
}: Props): ReactElement {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          input.current?.click();
        }}
        className={className}
      >
        {label}
      </button>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png"
        hidden
        data-testid="photo-input"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file !== undefined) {
            onFile(file);
          }
        }}
      />
    </>
  );
}
