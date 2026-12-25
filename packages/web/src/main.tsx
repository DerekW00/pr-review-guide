import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createApi } from "./api.js";
import { App } from "./app.js";
import { createContextApi } from "./context-api.js";
import { createLiveApi } from "./live-stream.js";
import { takeToken } from "./location.js";
import { createStudyApi } from "./study-api.js";
import { createWritersApi } from "./writers-api.js";
import "./tokens.css";
import "./shell.css";
import "./queue.css";
import "./study.css";
import "./card.css";
import "./unit.css";
import "./section-flow.css";

const root = document.getElementById("root");
if (!root) throw new Error("the page has no root element");

const token = takeToken(window);
const api = token === null ? null : createApi(token);
const study = token === null ? null : createStudyApi(token);
const live = token === null ? null : createLiveApi(token);
const context = token === null ? null : createContextApi(token);
const writers = token === null ? null : createWritersApi(token);

createRoot(root).render(
  <StrictMode>
    <App api={api} study={study} live={live} context={context} writers={writers} />
  </StrictMode>,
);
