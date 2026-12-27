import { Component, type ReactNode } from "react";

type Props = {
  /** For the one warning per failed asset. */
  url: string;
  /** What to draw instead when the asset fails to load or parse. */
  fallback: ReactNode;
  /** Names the fallback in the warning; "the template" unless the asset is not a garment. */
  instead?: string;
  children: ReactNode;
};

type State = { failed: boolean };

const DEFAULT_INSTEAD = "the template";

const warned = new Set<string>();

/** Warns once per URL, however many instances fail. */
export function warnAssetFailed(
  url: string,
  error: unknown,
  instead = DEFAULT_INSTEAD,
): void {
  if (warned.has(url)) return;
  warned.add(url);
  const reason = error instanceof Error ? error.message : String(error);
  console.warn(`Could not load "${url}", using ${instead} instead: ${reason}`);
}

/**
 * Catches a failed `useGLTF` below it (the loader throws), so a missing model
 * costs one garment its model, never the scene. Remount with a `key` of the URL.
 */
export class AssetBoundary extends Component<Props, State> {
  override state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  override componentDidCatch(error: unknown): void {
    warnAssetFailed(this.props.url, error, this.props.instead);
  }

  override render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
