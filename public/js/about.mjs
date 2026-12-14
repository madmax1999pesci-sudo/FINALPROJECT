// How it works and Resources: static pages; only the shared chrome and one offline note.
import { $ } from "./util.mjs";
import "./nav.mjs";

const note = $("#resources-offline");
if (note) {
  const update = () => { note.hidden = navigator.onLine; };
  update();
  window.addEventListener("online", update);
  window.addEventListener("offline", update);
}
