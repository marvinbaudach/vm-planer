import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { initialStateFromSearch } from "./state/deep-link.ts";
import "./styles/tokens.css";
import "./styles/global.css";
import { supportsWebGL2 } from "./ui/webgl2.ts";

const container = document.getElementById("root");
if (container === null) {
  throw new Error("Missing #root element.");
}

const webgl2 = supportsWebGL2();

createRoot(container).render(
  <StrictMode>
    <App
      webgl2={webgl2}
      initialState={initialStateFromSearch(window.location.search)}
    />
  </StrictMode>,
);
