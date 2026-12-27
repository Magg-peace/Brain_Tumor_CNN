import {getRoleGuide} from "./role-guides.js";

"use strict";

const roles = {
  doctor: {
    name: "Doctor / Radiologist", icon: "scan", title: "MRI review workspace",
    intro: "Review image planes, compare highlighted regions with the source scan, and inspect the classifier’s output.",
    context: "Review the source image alongside any overlay. A class score reflects the model output for one slice and does not establish a diagnosis.",
    tools: ["imaging", "studies", "guide"],
  },
  medres: {
    name: "Medical Researcher", icon: "flask", title: "Imaging research workspace",
    intro: "Explore the synthetic reference overlay, review experiment methods, and export recorded outputs for comparison.",
    context: "The synthetic mask provides a known reference for visualization. Compare a segmentation with a reference mask before interpreting overlap metrics such as Dice or IoU.",
    tools: ["imaging", "guide", "studies"],
  },
  ml: {
    name: "AI / ML Researcher", icon: "cpu", title: "Model performance & explainability",
    intro: "Inspect class scores, compare Grad-CAM with the input, and review the dataset split and evaluation scope.",
    context: "Grad-CAM weights the final MobileNetV2 feature maps using gradients for the selected class. The notebook reports accuracy on an image-level test set of 1,346 images.",
    tools: ["guide", "imaging", "studies"],
  },
  student: {
    name: "Medical Student", icon: "book", title: "Learn with interactive MRI",
    intro: "Practice identifying the three image planes on a synthetic scan and see how a model highlights parts of an image.",
    context: "Axial, coronal, and sagittal views slice the same volume in different directions. Move the slider to see the anatomy change between slices.",
    tools: ["guide", "imaging", "studies"],
  },
  faculty: {
    name: "Faculty / Academic Evaluator", icon: "file", title: "Project methodology & evaluation",
    intro: "Review the notebook workflow, check evaluation boundaries, and reproduce the demonstration from end to end.",
    context: "This project separates 2D classification, Grad-CAM, and MRI visualization. The notebook evaluation uses an image-level split, which limits conclusions about patient-level performance.",
    tools: ["guide", "studies", "imaging"],
  },
  visitor: {
    name: "General Visitor", icon: "user", title: "Explore brain MRI with AI",
    intro: "Try a sample scan and see how the workspace displays images, highlighted regions, and saved results.",
    context: "An MRI study contains many thin pictures called slices. A highlight can show a known region in a sample scan or where a model focused in one picture.",
    tools: ["imaging", "guide", "studies"],
  },
};

const pages = {
  overview: ["Overview", "grid"], imaging: ["MRI workspace", "scan"],
  studies: ["Study records", "file"], guide: ["Learning resources", "book"], activity: ["Account activity", "clock"],
};

const state = {
  user: null, studies: [], events: [], page: "overview",
  selected: null,
  auth: "login", role: "", resetToken: "", destination: null, imagingTool: "", imagingSample: "",
};

const $ = (selector, parent = document) => parent.querySelector(selector);
const html = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[c]);
const icon = (name) => `<svg aria-hidden="true"><use href="#i-${name}"/></svg>`;
const mark = () => `<span class="brand-mark">${icon("logo")}</span>`;
const brand = () => `${mark()}<span>NeuroVision<span class="brand-ai"> AI</span></span>`;
const roleChoices = () => Object.entries(roles).map(([key, value]) =>
  `<option value="${key}" ${state.role === key ? "selected" : ""}>${value.name}</option>`).join("");
const prettyDate = (value) => new Intl.DateTimeFormat(undefined, {dateStyle: "medium", timeStyle: "short"}).format(value * 1000);
const percent = (value) => `${(value * 100).toFixed(1)}%`;
const studyCode = (value) => `NV-${String(value).padStart(4, "0")}`;

async function api(path, data) {
  const options = data === undefined ? {} : {method: "POST", headers: {"X-Neurovision": "workspace"}};
  if (data instanceof FormData) {
    options.body = data;
  } else if (data !== undefined) {
    options.headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(data);
  }
  const response = await fetch(`/api/${path}`, options);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "The request could not be completed.");
  return result;
}

let toastTimer;
function notify(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 3800);
}

function setError(element, message) {
  element.textContent = message;
  element.hidden = !message;
}

function renderAudiences() {
  $("#audience-grid").innerHTML = Object.entries(roles).map(([key, role]) => `
    <button type="button" class="audience-card" data-auth="signup" data-role="${key}">
      <span class="feature-icon mint">${icon(role.icon)}</span>
      <span><strong>${role.name}</strong><p>${role.intro}</p></span>
    </button>`).join("");
}

function authField(label, key, type, autocomplete, extra = "") {
  return `<label class="field">${label}<input name="${key}" type="${type}" autocomplete="${autocomplete}" required ${extra}></label>`;
}

function renderAuth() {
  const mode = state.auth;
  const heading = {
    login: ["Welcome back", "Sign in to access your MRI workspace.", "Sign in"],
    signup: ["Create your account", "Choose a role to personalize your NeuroVision workspace.", "Create account"],
    forgot: ["Reset your password", "Enter the email address linked to your account.", "Send reset link"],
    reset: ["Set a new password", "Choose a password with at least 8 characters.", "Update password"],
  }[mode];
  const settingPassword = mode === "signup" || mode === "reset";
  const name = authField("Full name", "name", "text", "name", 'maxlength="80"');
  const email = authField("Email address", "email", "email", "email", 'maxlength="254"');
  const password = authField("Password", "password", "password", settingPassword ? "new-password" : "current-password",
    settingPassword ? 'minlength="8" maxlength="128"' : 'maxlength="128"');
  const roleField = `<label class="field">Workspace role<select name="role" required><option value="">Select a role</option>${roleChoices()}</select></label>`;
  $("#auth-content").innerHTML = `${mark()}<h2 id="auth-title">${heading[0]}</h2><p>${heading[1]}</p>
    <form class="form" id="auth-form">
      ${mode === "signup" ? name : ""}
      ${mode !== "reset" ? email : ""}
      ${mode !== "forgot" ? password : ""}
      ${mode === "signup" ? roleField : ""}
      ${mode === "login" ? '<button type="button" class="text-btn align-end" data-auth="forgot">Forgot password?</button>' : ""}
      <p class="form-error" role="alert" hidden></p>
      <button class="btn primary" type="submit">${heading[2]} ${icon("arrow")}</button>
    </form>
    <div class="form-switch">${mode === "login"
      ? 'New to NeuroVision? <button class="text-btn" data-auth="signup">Create an account</button>'
      : '<button class="text-btn" data-auth="login">Back to sign in</button>'}</div>`;
}

function openAuth(mode, role = "") {
  if (state.user && mode !== "reset") {
    openWorkspace();
    return;
  }
  state.auth = mode;
  if (role) state.role = role;
  renderAuth();
  const dialog = $("#auth-dialog");
  if (!dialog.open) dialog.showModal();
  $("input", dialog)?.focus();
}

async function submitAuth(form) {
  const mode = state.auth;
  const endpoint = mode === "forgot" ? "forgot" : mode;
  const data = Object.fromEntries(new FormData(form));
  if (mode === "reset") data.token = state.resetToken;
  const button = $('button[type=submit]', form);
  const message = $(".form-error", form);
  button.disabled = true;
  setError(message, "");
  try {
    const result = await api(endpoint, data);
    if (mode === "forgot") {
      $("#auth-content").innerHTML = `${mark()}<h2 id="auth-title">Reset link requested</h2>
        <p>If an account matches that email, a reset link will be available for 30 minutes.</p>
        ${result.localDelivery ? '<p class="inline-status">Local mode delivers reset messages to the application outbox.</p>' : ""}
        <div class="form-switch"><button class="text-btn" data-auth="login">Back to sign in</button></div>`;
    } else if (mode === "reset") {
      state.user = null;
      state.resetToken = "";
      history.replaceState(null, "", "/");
      showLanding();
      openAuth("login");
      notify("Password updated. Sign in with your new password.");
    } else {
      state.user = result.user;
      $("#auth-dialog").close();
      const destination = state.destination;
      state.destination = null;
      await openWorkspace(destination);
    }
  } catch (err) {
    setError(message, err.message);
  } finally {
    button.disabled = false;
  }
}

function showLanding() {
  $("#landing").hidden = false;
  $("#workspace").hidden = true;
  renderAudiences();
  $("#nav-signin").textContent = state.user ? "My workspace" : "Sign in";
  document.title = "NeuroVision AI | Brain MRI research workspace";
}

async function loadStudies() {
  state.studies = (await api("studies")).studies;
}

const imagingTools = new Set(["upload", "viewer", "classification", "segmentation", "3d", "gradcam", "results", "reports", "education"]);

function workspaceSelection() {
  const params = new URLSearchParams(location.search);
  if (params.get("open") === "imaging") {
    const tool = params.get("tool");
    const sample = params.get("sample");
    return {page: "imaging", tool: imagingTools.has(tool) ? tool : "", sample: ["glioma", "meningioma", "pituitary"].includes(sample) ? sample : ""};
  }
  if (params.get("open") === "records" || params.has("study")) {
    return {page: "studies", study: Number(params.get("study")) || null};
  }
  return {page: "overview"};
}

function workspaceUrl(page, tool = "", study = null, sample = "") {
  if (page === "imaging") return "/workspace?open=imaging" + (tool ? "&tool=" + tool : "") + (sample ? "&sample=" + sample : "");
  if (page === "studies") return study ? "/workspace?study=" + study : "/workspace?open=records";
  return "/workspace";
}

async function openWorkspace(selection = null) {
  const target = selection || (location.pathname === "/workspace" ? workspaceSelection() : {page: "overview"});
  const url = workspaceUrl(target.page, target.tool, target.study, target.sample);
  if (location.pathname + location.search !== url) history.pushState(null, "", url);
  state.page = target.page;
  state.selected = target.study ?? null;
  if (target.page === "imaging") {
    state.imagingTool = target.tool ?? "";
    state.imagingSample = target.sample ?? "";
  }
  $("#landing").hidden = true;
  $("#workspace").hidden = false;
  document.title = "NeuroVision AI | Workspace";
  renderWorkspace();
  window.scrollTo(0, 0);
  try {
    await loadStudies();
    if (state.user && location.pathname === "/workspace" && state.page !== "imaging") renderWorkspace();
  } catch (err) {
    notify(err.message);
  }
}

function syncImaging() {
  const frame = $("#imaging-frame");
  if (!frame || !state.user) return;
  frame.contentWindow.postMessage({
    type: "neurovision:workspace",
    role: state.user.role,
    tool: state.imagingTool,
  }, location.origin);
}

function renderImaging() {
  const host = $("#imaging-host");
  let frame = $("#imaging-frame");
  if (!frame) {
    frame = document.createElement("iframe");
    frame.id = "imaging-frame";
    frame.title = "MRI tools, analysis, and reports";
    frame.src = "/imaging/?embed=1" + (state.imagingSample ? "&sample=" + state.imagingSample : "") + "#/" + state.imagingTool;
    frame.addEventListener("load", syncImaging);
    host.append(frame);
  } else {
    syncImaging();
  }
}

function renderWorkspace() {
  const role = roles[state.user.role];
  const imaging = state.page === "imaging";
  const nav = Object.entries(pages).map(([page, [label, image]]) =>
    `<button class="side-item" data-page="${page}" ${state.page === page ? 'aria-current="page"' : ""}>${icon(image)}${label}</button>`).join("");
  const views = {overview, studies, guide, activity};
  $("#workspace-sidebar").innerHTML = `
    <a href="/" class="brand" aria-label="NeuroVision AI landing page">${brand()}</a>
    <nav aria-label="Workspace navigation"><span class="kicker">Workspace</span>${nav}</nav>
    <div class="side-bottom"><a class="side-item" href="/">${icon("external")}Landing page</a>
      <button class="side-item" data-action="logout">${icon("logout")}Sign out</button></div>`;
  $("#workspace-header").innerHTML = `
    <button class="btn outline" data-action="choose-role">${icon(role.icon)}${role.name}${icon("down")}</button>
    <div class="profile"><span class="avatar" aria-hidden="true">${html(state.user.name.trim()[0]?.toUpperCase())}</span><span>${html(state.user.name)}</span></div>`;
  $("#workspace-content").hidden = imaging;
  $("#imaging-host").hidden = !imaging;
  $("#workspace").classList.toggle("workspace-with-imaging", imaging);
  if (imaging) {
    renderImaging();
  } else {
    $("#workspace-content").innerHTML = views[state.page](role);
  }
}

function workspaceTitle(title, intro) {
  return `<div class="page-title"><h1>${title}</h1><p>${intro}</p></div>`;
}

function overview(role) {
  const demoCount = state.studies.filter((study) => study.source === "demo").length;
  return `
    <section class="dashboard-intro"><span class="kicker">${role.name}</span><h1>${role.title}</h1><p>${role.intro}</p>
      <div class="hero-actions"><button class="btn primary" data-imaging="upload">Upload MRI study ${icon("upload")}</button>
      <button class="btn outline" data-page="imaging">Open MRI workspace ${icon("scan")}</button></div>
    </section>
    <div class="metrics">
      <div class="metric-card"><span>Saved studies</span><strong>${state.studies.length}</strong></div>
      <div class="metric-card"><span>Sample runs</span><strong>${demoCount}</strong></div>
      <div class="metric-card"><span>Live predictions</span><strong>${state.studies.length - demoCount}</strong></div>
    </div>
    <h2 class="workspace-heading">Recommended for your role</h2>
    <div class="tools">${role.tools.map((key) => `<button class="tool-card" data-page="${key}"><span class="feature-icon mint">${icon(pages[key][1])}</span>${pages[key][0]}${icon("arrow")}</button>`).join("")}</div>
    <section class="panel"><h2>How to read the output</h2><p>${role.context}</p></section>
    <section class="panel"><h2>Recent study records</h2>${studyTable(state.studies.slice(0, 5))}</section>`;
}

function studyTable(rows) {
  if (!rows.length) return '<p class="empty">Your saved results will appear here after you run an analysis.</p>';
  return `<div class="table-scroll"><table class="study-table">
    <thead><tr><th>Study</th><th>Source</th><th>Top result</th><th>Input</th><th>Saved</th><th>Export</th></tr></thead>
    <tbody>${rows.map((item) => {
      const score = Number.isFinite(item.result?.score) ? ` (${percent(item.result.score)})` : "";
      const input = item.result?.input;
      const inputLabel = input
        ? `${input.modality} · ${input.plane} ${input.slice}/${input.slice_count}`
        : "—";
      const displayName = item.result?.image_name || item.title;
      return `<tr>
      <td><button class="text-btn" data-study="${item.id}">${studyCode(item.id)}</button><br>${html(displayName)}</td>
      <td><span class="tag ${item.source === "demo" ? "demo" : ""}">${item.source === "demo" ? "Simulated" : "Model output"}</span></td>
      <td>${html(item.result.label)}${html(score)}</td>
      <td>${html(inputLabel)}</td>
      <td>${prettyDate(item.created)}</td>
      <td><a class="text-btn" href="/api/studies/${item.id}/report" download>JSON</a></td>
    </tr>`;
    }).join("")}</tbody></table></div>`;
}

function resultPanel(study) {
  if (!study) return "";
  const result = study.result || {};
  const scores = Object.entries(result.scores || {}).sort(([, a], [, b]) => b - a);
  const note = study.source === "demo"
    ? "Simulated class scores for the synthetic study."
    : "Model scores for this slice. The uploaded scan is discarded after inference.";
  const scoreHeading = Number.isFinite(result.score) ? ` · ${percent(result.score)}` : "";
  const imageName = result.image_name || study.title;
  const input = result.input;
  const segEntries = Object.entries(result.segmentation || {});
  const details = [
    ["Image", imageName],
    input ? ["Dimensions", `${input.dimensions.join(" × ")} voxels`] : null,
    input ? ["Modality / slice", `${input.modality} · ${input.plane} slice ${input.slice} of ${input.slice_count}`] : null,
    result.reference_mask_provided !== undefined ? ["Reference mask", result.reference_mask_provided ? "Provided" : "Not provided"] : null,
    result.gradcam_available !== undefined ? ["Grad-CAM", result.gradcam_available ? "Generated" : "Unavailable"] : null,
    result.agreement?.dice != null ? ["Inter-model agreement", `Dice ${result.agreement.dice.toFixed(3)} · IoU ${result.agreement.iou.toFixed(3)} (no reference mask)`] : null,
  ].filter(Boolean);
  return `<section class="panel"><span class="kicker">${studyCode(study.id)} · ${html(result.model)}</span>
    <h2>${html(result.label)}${html(scoreHeading)}</h2><p>${note}</p>
    <ul class="activity-list">${details.map(([label, value]) => `<li><strong>${html(label)}</strong><span>${html(value)}</span></li>`).join("")}</ul>
    ${scores.length ? `<ul class="score-list">${scores.map(([label, score]) => `
      <li><span>${html(label)}</span><meter min="0" max="1" value="${score}" aria-label="${html(label)}"></meter><span>${percent(score)}</span></li>`).join("")}</ul>` : ""}
    ${result.classifiers?.length > 1 ? `<details class="classifier-details"><summary>Classifier comparison</summary><ul class="activity-list">${result.classifiers.map((model) =>
      `<li><strong>${html(model.name)}</strong><span>${html(({glioma:"Glioma",meningioma:"Meningioma",notumor:"No tumour",pituitary:"Pituitary"})[model.pred])} · ${percent(Math.max(...model.probs))}</span></li>`).join("")}</ul></details>` : ""}
    ${segEntries.length ? `<details class="classifier-details"><summary>Segmentation models</summary><ul class="activity-list">${segEntries.map(([, seg]) => {
      const overlap = seg.dice != null && seg.iou != null
        ? ` · ${seg.metric_type === "inter_model_agreement" ? "agreement " : ""}Dice ${seg.dice.toFixed(3)}, IoU ${seg.iou.toFixed(3)}`
        : "";
      return `<li><strong>${html(seg.model)}${seg.loss ? ` (${html(seg.loss)})` : ""}</strong><span>${html(seg.positive_voxels)} voxels${html(overlap)}</span></li>`;
    }).join("")}</ul></details>` : ""}
    <div class="section-actions"><a class="btn outline" href="/api/studies/${study.id}/report" download>Export result ${icon("external")}</a></div></section>`;
}

function studies() {
  const selected = state.studies.find((item) => item.id === state.selected);
  return `${workspaceTitle("Study records", "Review and export the results saved to your account.")}
    ${resultPanel(selected)}
    <section class="panel"><h2>Saved results</h2>${studyTable(state.studies)}
    <div class="section-actions"><button class="btn primary" data-page="imaging">Open MRI workspace ${icon("arrow")}</button></div></section>`;
}

function guide() {
  const guide = getRoleGuide(state.user.role);
  return `${workspaceTitle(guide.title, guide.intro)}
    <section class="panel learning-resources">
      <span class="kicker">${guide.depth}</span>
      <div class="learning-chapters">${guide.chapters.map(([title, summary, detail]) =>
        `<details><summary>${title}</summary><p>${summary}</p><p class="learning-detail">${detail}</p></details>`).join("")}</div>
      <div class="section-actions"><button class="btn primary" data-imaging="${guide.tool}">${guide.action} ${icon("arrow")}</button></div>
    </section>`;
}

function activity() {
  return `${workspaceTitle("Account activity", "Review recent sign-ins and account changes.")}
    <section class="panel"><h2>Recent events</h2>
    ${state.events.length ? `<ul class="activity-list">${state.events.map((entry) =>
      `<li><strong>${html(entry.event)}</strong><time datetime="${new Date(entry.created * 1000).toISOString()}">${prettyDate(entry.created)}</time></li>`).join("")}</ul>`
      : '<p class="empty">No account events to show.</p>'}</section>`;
}

async function navigate(page) {
  state.page = page;
  const url = workspaceUrl(page, state.imagingTool, state.selected);
  if (location.pathname + location.search !== url) history.pushState(null, "", url);
  if (page === "activity") state.events = (await api("activity")).events;
  if (page === "studies" || page === "overview") await loadStudies();
  renderWorkspace();
  window.scrollTo(0, 0);
  if (page === "imaging") return;
  $(".dashboard-content h1")?.setAttribute("tabindex", "-1");
  $(".dashboard-content h1")?.focus({preventScroll: true});
}

function chooseRole() {
  $("#role-options").innerHTML = Object.entries(roles).map(([key, role]) =>
    `<button class="role-button" data-set-role="${key}" aria-pressed="${state.user.role === key}">${icon(role.icon)}${role.name}</button>`).join("");
  setError($("#role-error"), "");
  $("#role-dialog").showModal();
}

async function changeRole(button) {
  button.disabled = true;
  try {
    state.user = (await api("role", {role: button.dataset.setRole})).user;
    $("#role-dialog").close();
    syncImaging();
    await navigate(state.page === "imaging" ? "imaging" : "overview");
    notify("Workspace role updated.");
  } catch (err) {
    setError($("#role-error"), err.message);
  } finally {
    button.disabled = false;
  }
}

async function signOut() {
  await api("logout", {});
  $("#imaging-host").replaceChildren();
  $("#workspace-content").replaceChildren();
  Object.assign(state, {user: null, selected: null, page: "overview", studies: [], events: [], imagingTool: "", destination: null});
  history.replaceState(null, "", "/");
  showLanding();
  window.scrollTo(0, 0);
  notify("Signed out.");
}

document.addEventListener("click", async (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  const {auth, role, close, page, action, study, setRole, imaging} = button.dataset;
  try {
    if (close) $("#" + close).close();
    if (auth) openAuth(auth, role);
    if (page) {
      state.selected = null;
      if (page === "imaging") state.imagingTool = "viewer";
      await navigate(page);
    }
    if (imaging !== undefined) {
      if (imaging) state.imagingTool = imaging;
      await navigate("imaging");
    }
    if (action === "choose-role") chooseRole();
    if (action === "logout") await signOut();
    if (study) {
      state.selected = Number(study);
      await navigate("studies");
    }
    if (setRole) await changeRole(button);
  } catch (err) {
    notify(err.message);
  }
});

document.addEventListener("submit", async (event) => {
  if (event.target.id === "auth-form") {
    event.preventDefault();
    await submitAuth(event.target);
  }
});

function resetFromUrl() {
  const token = new URLSearchParams(location.hash.slice(1)).get("reset");
  if (!token) return;
  state.resetToken = token;
  history.replaceState(null, "", "/");
  showLanding();
  openAuth("reset");
}

window.addEventListener("message", (event) => {
  if (event.origin !== location.origin || event.source !== $("#imaging-frame")?.contentWindow || !state.user) return;
  if (event.data?.type === "neurovision:records") {
    state.selected = Number(event.data.study) || null;
    navigate("studies").catch((err) => notify(err.message));
  }
  if (event.data?.type === "neurovision:tool" && state.page === "imaging") {
    const tool = event.data.tool;
    if (tool === "" || imagingTools.has(tool)) {
      state.imagingTool = tool;
      history.replaceState(null, "", workspaceUrl("imaging", tool, null, state.imagingSample));
    }
  }
});

window.addEventListener("popstate", () => {
  if (location.pathname === "/workspace" && state.user) openWorkspace(workspaceSelection());
  else showLanding();
  resetFromUrl();
});

async function start() {
  showLanding();
  try {
    Object.assign(state, await api("session"));
    if (location.hash.startsWith("#reset=")) {
      resetFromUrl();
      return;
    }
    const params = new URLSearchParams(location.search);
    if (location.pathname === "/workspace") {
      const selection = workspaceSelection();
      if (state.user) {
        await openWorkspace(selection);
      } else {
        state.destination = selection;
        history.replaceState(null, "", "/");
        openAuth("login");
      }
    } else {
      showLanding();
      if (params.get("signin") === "1") {
        state.destination = workspaceSelection();
        history.replaceState(null, "", "/");
        if (state.user) await openWorkspace(state.destination);
        else openAuth("login");
      }
    }
  } catch (err) {
    showLanding();
    notify(err.message);
  }
}

start();
