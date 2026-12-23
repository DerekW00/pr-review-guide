import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createApi } from "./api.js";
import { App } from "./app.js";
import { takeToken } from "./location.js";
import "./style.css";

const root = document.getElementById("root");
if (!root) throw new Error("the page has no root element");

const token = takeToken(window);
const api = token === null ? null : createApi(token);

createRoot(root).render(
  <StrictMode>
    <App api={api} />
  </StrictMode>,
);
