import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { startApp } from "./app-store.ts";
import { startLang } from "./lang.ts";
import "./styles.css";

const container = document.getElementById("root");
if (container === null) {
  throw new Error("wall.html has no #root element");
}

startLang();
void startApp();

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
