import { createRoot } from "react-dom/client";
import { RouterProvider } from "@tanstack/react-router";
import { getRouter } from "./router";

const root = document.getElementById("root");

if (!root) {
  throw new Error("Seatly could not find the root element in index.html.");
}

createRoot(root).render(<RouterProvider router={getRouter()} />);
