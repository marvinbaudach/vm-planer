import { createRoot } from "react-dom/client";
import "../shared/styles.css";
import { BenchApp } from "./BenchApp.tsx";

const container = document.getElementById("root");
if (!container) throw new Error("#root is missing");
createRoot(container).render(<BenchApp />);
