const root = document.querySelector("#root");

function showFailure(error) {
  console.error("MRI workspace startup failed", error);
  const heading = document.createElement("h2");
  heading.textContent = "The MRI workspace could not load";
  const message = document.createElement("p");
  message.textContent = "Reload this panel to reconnect to the local app.";
  const retry = document.createElement("button");
  retry.type = "button";
  retry.className = "btn btn-primary";
  retry.textContent = "Reload MRI workspace";
  retry.addEventListener("click", () => location.reload());
  const panel = document.createElement("section");
  panel.className = "page";
  panel.setAttribute("role", "alert");
  panel.append(heading, message, retry);
  root.replaceChildren(panel);
}

window.addEventListener("error", (event) => {
  if (root.childElementCount === 1 && root.firstElementChild?.id === "imaging-loading") {
    showFailure(event.error || event.message);
  }
});
import("./reference.js").catch(showFailure);
