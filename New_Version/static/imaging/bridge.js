export async function workspaceRequest(path, body) {
  const headers = {"X-Neurovision": "workspace"};
  if (!(body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(body);
  }
  const response = await fetch(path, {method: "POST", headers, body});
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "The analysis request could not be completed.");
  return data;
}

export function preferredModality(study) {
  return ["T1gd", "T1", "FLAIR", "T2"].find((name) => study.modalities[name]) || Object.keys(study.modalities)[0];
}

export function describePlane([width, height, depth], plane) {
  if (plane === "sagittal") return {width: height, height: depth, count: width};
  if (plane === "coronal") return {width, height: depth, count: height};
  return {width, height, count: depth};
}

export function displaySlice([width, height, depth], volume, plane, index) {
  const shape = describePlane([width, height, depth], plane);
  if (!Number.isInteger(index) || index < 0 || index >= shape.count) {
    throw new Error("The selected slice is outside this study.");
  }
  const out = new Uint8Array(shape.width * shape.height);
  const area = width * height;
  for (let row = 0; row < shape.height; row++) {
    for (let col = 0; col < shape.width; col++) {
      const offset = plane === "sagittal" ? index + col * width + (depth - 1 - row) * area
        : plane === "coronal" ? col + index * width + (depth - 1 - row) * area
        : col + (height - 1 - row) * width + index * area;
      out[row * shape.width + col] = volume[offset];
    }
  }
  return out;
}

export function centerSlice(study, modality, plane = "axial") {
  const {count} = describePlane(study.dims, plane);
  const values = study.modalities[modality];
  const middle = Math.floor(count / 2);
  for (let distance = 0; distance < count; distance++) {
    for (const index of [middle - distance, middle + distance]) {
      if (index < 0 || index >= count) continue;
      if (displaySlice(study.dims, values, plane, index).some((value) => value > 0)) return index;
    }
  }
  return middle;
}

function decode(text) {
  return Uint8Array.from(atob(text), (character) => character.charCodeAt(0));
}

export async function uploadInference(study, environment, modality, index, plane = "axial") {
  const slice = displaySlice(study.dims, study.modalities[modality], plane, index);
  if (!slice.some((value) => value > 0)) throw new Error("Choose a slice with image signal.");
  const body = new FormData();
  body.append("study", JSON.stringify({
    dims: study.dims,
    modality,
    slice: index,
    plane,
    pixel_order: "display",
    name: typeof study.name === "string" ? study.name : "",
    has_reference: !!study.gt,
  }));
  body.append("slice", new Blob([slice]), "slice.bin");
  if (environment.segmenters.length) {
    const flairFallback = study.modalities.FLAIR
      || study.modalities.T1gd
      || study.modalities.T1
      || study.modalities.T2
      || Object.values(study.modalities)[0];
    if (flairFallback) body.append("flair", new Blob([flairFallback]), "flair.bin");
  }
  const result = await workspaceRequest("/api/imaging/analyze", body);
  const models = result.classification?.models ?? [];
  return {
    classification: {available: !!models.length, models: models.map((model) => ({
      ...model, kind: "live", conf: Math.max(...model.probs),
    }))},
    segmentation: Object.fromEntries(Object.entries(result.segmentation).map(([id, model]) => [
      id, {id, name: model.name, loss: model.loss, kind: "approximation", mask: decode(model.mask_b64),
        positive_voxels: model.positive_voxels,
        dice: model.dice ?? null, iou: model.iou ?? null,
        metric_type: model.metric_type || null}
    ])),
    cam: result.gradcam_b64 ? decode(result.gradcam_b64) : null,
    index: result.cam_slice,
    plane: result.cam_plane || "axial",
    modality,
    notes: result.notes,
    study: result.study,
  };
}
export function activationReference(heatmap, reference) {
  if (!heatmap || !reference || heatmap.length !== reference.length) return null;
  let total = 0;
  let inside = 0;
  for (let index = 0; index < heatmap.length; index++) {
    const value = heatmap[index];
    if (value <= 128) continue;
    total += value;
    if (reference[index]) inside += value;
  }
  return total ? inside / total : null;
}

export function computeInterModelAgreement(models) {
  const left = models.find((item) => item.id === "baseline" && item.kind !== "unavailable");
  const right = models.find((item) => item.id === "experimental" && item.kind !== "unavailable");
  if (!left?.mask || !right?.mask || left.mask.length !== right.mask.length) return null;
  let intersection = 0;
  let leftCount = 0;
  let rightCount = 0;
  for (let index = 0; index < left.mask.length; index++) {
    const a = left.mask[index] > 0;
    const b = right.mask[index] > 0;
    if (a) leftCount++;
    if (b) rightCount++;
    if (a && b) intersection++;
  }
  const denominator = leftCount + rightCount;
  if (!denominator) return {empty: true, dice: null, iou: null};
  const union = denominator - intersection;
  return {empty: false, dice: (2 * intersection) / denominator, iou: intersection / union};
}
