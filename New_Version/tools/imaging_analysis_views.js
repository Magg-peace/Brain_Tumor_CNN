function ImagingOutputNotice() {
  const {study, analysis, status, backend} = bn();
  if (!study || !analysis) return null;
  const simulated = study.source === "demo";
  const analyzing = status === "running" && !simulated;
  const message = simulated
    ? "Synthetic study. Class scores, masks, and activation are simulated. Overlap metrics use the phantom’s reference mask."
    : analyzing
      ? "Analysis is running. You can explore the scan while the models process the selected slice."
      : analysis.mode === "live"
        ? "Model outputs are available for this study."
        : study.hasPHI
          ? "The scan stayed in the viewer because identifying DICOM tags were detected."
          : backend?.status === "ok" ? "The uploaded scan is available for review. This selection has no saved model output."
            : "The uploaded scan is available for review. The model server is unavailable.";
  return $.jsxs("div", {className: `callout ${!simulated && analysis.mode === "live" ? "good" : "warn"}`,
    role: analyzing ? "status" : undefined, children: [
      $.jsx(di, {size: 18}),
      $.jsxs("div", {children: [
        $.jsx("p", {style: {margin: 0}, children: message}),
        !!analysis.notes?.length && $.jsx("ul", {className: "imaging-note-list",
          children: analysis.notes.map((note, index) => $.jsx("li", {children: note}, index))}),
      ]}),
    ]});
}

function PlaneChoices({study, value, onChange}) {
  const planes = study.dims[2] > 1 ? ["axial", "coronal", "sagittal"] : ["axial"];
  return $.jsx("div", {
    className: "seg", role: "group", "aria-label": "Plane",
    children: planes.map((plane) => $.jsx("button", {
      type: "button", className: value === plane ? "on" : "", "aria-pressed": value === plane,
      onClick: () => onChange(plane), children: plane[0].toUpperCase() + plane.slice(1),
    }, plane)),
  });
}

function SliceStepper({plane, slice, count, onChange}) {
  if (count === 1) return $.jsx("p", {className: "slice-readout", children: "Single image · slice 1 of 1"});
  const label = plane[0].toUpperCase() + plane.slice(1);
  return $.jsxs("div", {className: "slice-stepper", children: [
    $.jsxs("label", {className: "slice-stepper-range", children: [
      label + " slice",
      $.jsx("input", {type: "range", min: 1, max: count, value: slice + 1,
        onChange: ({target}) => onChange(Number(target.value) - 1)}),
    ]}),
    $.jsx("output", {children: `${slice + 1}/${count}`}),
    $.jsxs("div", {className: "slice-stepper-buttons", children: [
      $.jsx("button", {type: "button", className: "btn btn-sm", disabled: slice <= 0,
        "aria-label": "Previous " + plane + " slice", onClick: () => onChange(slice - 1), children: "‹"}),
      $.jsx("button", {type: "button", className: "btn btn-sm", disabled: slice >= count - 1,
        "aria-label": "Next " + plane + " slice", onClick: () => onChange(slice + 1), children: "›"}),
    ]}),
  ]});
}

function IntegratedGradCAMPage() {
  const {study, analysis} = bn();
  return $.jsxs("div", {className: "page analysis-page", children: [
    $.jsx(Wa, {title: "Grad-CAM", icon: ni, sub: "Inspect activation on the selected MRI slice.",
      children: $.jsx(IntegratedStudySelector, {})}),
    study && analysis ? $.jsx(ActiveGradCAM, {study, analysis}, study.id) : $.jsx(IntegratedEmptyStudy, {}),
  ]});
}

function ActiveGradCAM({study, analysis}) {
  const {backend, status, rerun} = bn();
  const simulated = study.source === "demo";
  const [plane, setPlane] = lo.useState(analysis.camPlane || "axial");
  const [modality, setModality] = lo.useState(analysis.inputModality || preferredModality(study));
  const [slice, setSlice] = lo.useState(() => analysis.camSlice ??
    (study.gt ? no(study.dims, study.gt, plane) : centerSlice(study, modality, plane)));
  const [opacity, setOpacity] = lo.useState(.55);
  const [threshold, setThreshold] = lo.useState(0);
  lo.useEffect(() => {
    if (simulated || analysis.camSlice == null || !analysis.inputModality) return;
    setPlane(analysis.camPlane || "axial");
    setSlice(analysis.camSlice);
    setModality(analysis.inputModality);
  }, [simulated, analysis.camPlane, analysis.camSlice, analysis.inputModality]);
  const {count} = describePlane(study.dims, plane);
  const matching = simulated || (plane === (analysis.camPlane || "axial") &&
    slice === analysis.camSlice && modality === analysis.inputModality);
  const cam = lo.useMemo(() => matching && analysis.cam ?
    (threshold ? Uint8Array.from(analysis.cam, (value) => value >= threshold * 255 ? value : 0) : analysis.cam)
    : null, [matching, analysis.cam, threshold]);
  const blank = lo.useMemo(() => new Uint8Array(study.dims.reduce((size, length) => size * length, 1)), [study]);
  const overlap = lo.useMemo(() => matching && analysis.cam && study.gt ? activationReference(
    displaySlice(study.dims, analysis.cam, plane, slice), displaySlice(study.dims, study.gt, plane, slice),
  ) : null, [matching, analysis.cam, study, plane, slice]);
  const image = study.modalities[modality];
  const sliceView = {study, plane, index: slice, image, interactive: true, onSlice: (direction) =>
    setSlice((current) => Math.max(0, Math.min(count - 1, current + direction)))};
  const readyToAnalyze = !simulated && !study.hasPHI && !!backend?.classifiers.length;
  const updatePlane = (next) => {
    setPlane(next);
    setSlice(study.gt ? no(study.dims, study.gt, next) : centerSlice(study, modality, next));
  };
  const range = (label, value, update) => $.jsxs("label", {className: "cam-range", children: [
    $.jsx("span", {children: label}),
    $.jsx("input", {type: "range", min: 0, max: 1, step: .05, value, disabled: !cam,
      onChange: ({target}) => update(Number(target.value))}),
    $.jsx("output", {children: `${Math.round(value * 100)}%`}),
  ]});

  return $.jsxs($.Fragment, {children: [
    $.jsx(La, {}),
    $.jsxs("div", {className: "grid g-viewer mt", children: [
      $.jsxs(Ga, {title: "Activation viewer", children: [
        $.jsxs("div", {className: "study-tiles", children: [
          $.jsx(Xs, {...sliceView, caption: `Original · ${modality}`}),
          cam && $.jsx(Xs, {...sliceView, image: blank, cam, camAlpha: 1, orient: false, caption: "Grad-CAM heatmap"}),
          cam && $.jsx(Xs, {...sliceView, cam, camAlpha: opacity, caption: "Grad-CAM overlay"}),
          study.gt && $.jsx(Xs, {...sliceView, mask: study.gt, maskStyle: study.gtStyle || (study.source === "demo" ? "labels" : "binary"),
            mode: "overlay", caption: "Supplied reference mask"}),
        ]}),
        !cam && $.jsx("p", {className: "study-hint", children: matching ?
          "No Grad-CAM map is available for this slice." : "Run analysis for this plane, modality, and slice to show its Grad-CAM."}),
        overlap != null && $.jsx("p", {className: "study-hint", children:
          `${(overlap * 100).toFixed(1)}% of high-activation intensity on this slice overlaps the reference mask.`}),
        $.jsx(IntegratedRoleNote, {topic: "gradcam"}),
      ]}),
      $.jsxs(Ga, {title: "Controls", className: "study-controls", children: [
        $.jsx(PlaneChoices, {study, value: plane, onChange: updatePlane}),
        $.jsxs("label", {className: "report-field", children: [
          "Background modality",
          $.jsx("select", {value: modality, onChange: ({target}) => setModality(target.value),
            children: Object.keys(study.modalities).map((name) => $.jsx("option", {value: name, children: name}, name))}),
        ]}),
        $.jsx(SliceStepper, {plane, slice, count, onChange: setSlice}),
        readyToAnalyze && $.jsx("button", {className: "btn btn-primary", type: "button",
          disabled: status === "running", onClick: () => rerun(modality, slice, plane),
          children: status === "running" ? "Analyzing…" : "Analyze selected slice"}),
        range("Opacity", opacity, setOpacity),
        range("Threshold", threshold, setThreshold),
        $.jsx("p", {className: "study-hint", children: simulated ?
          "Simulated activation is available across the example volume." :
          "Each live activation map belongs to one analyzed slice. Tumour boundaries require a segmentation mask."}),
      ]}),
    ]}),
  ]});
}

function IntegratedSegmentationPage() {
  const {study, analysis} = bn();
  return $.jsxs("div", {className: "page analysis-page", children: [
    $.jsx(Wa, {title: "Segmentation", icon: mi, sub: "Compare the scan, mask, and per-slice measurements.",
      children: $.jsx(IntegratedStudySelector, {})}),
    study && analysis ? $.jsx(ActiveSegmentation, {study, analysis}, study.id) : $.jsx(IntegratedEmptyStudy, {}),
  ]});
}

function ActiveSegmentation({study, analysis}) {
  const [plane, setPlane] = lo.useState("axial");
  const [slice, setSlice] = lo.useState(() => study.gt ? no(study.dims, study.gt, "axial") :
    Math.floor(study.dims[2] / 2));
  const [source, setSource] = lo.useState("experimental");
  const [tab, setTab] = lo.useState("images");
  const {count} = describePlane(study.dims, plane);
  const models = analysis.segmentation.models.filter((model) => model.kind !== "unavailable");
  const selected = models.find((model) => model.id === source) || models[0];
  const mask = selected?.mask || study.gt;
  const selectedLabel = selected?.name || "Supplied reference mask";
  const hasCompare = models.length > 1;
  const showError = selected && study.gt;
  const shownTab = tab === "compare" && !hasCompare || tab === "error" && !showError ? "images" : tab;
  const area = lo.useMemo(() => mask ? ro(study.dims, mask, plane) : [], [study, mask, plane]);
  const reference = lo.useMemo(() => study.gt ? ro(study.dims, study.gt, plane) : [], [study, plane]);
  const dice = lo.useMemo(() => selected && study.gt ? Bt(study.dims, selected.mask, study.gt,
    {sagittal: 0, coronal: 1, axial: 2}[plane]) : [], [study, selected, plane]);
  const errors = lo.useMemo(() => {
    if (!selected || !study.gt) return null;
    return Uint8Array.from(selected.mask, (value, index) => value ? study.gt[index] ? 3 : 2 : study.gt[index] ? 1 : 0);
  }, [study, selected]);
  const input = study.modalities.FLAIR || study.modalities[preferredModality(study)];
  const style = !selected && study.gtStyle === "labels" ? "labels" : "binary";
  const sliceView = {study, plane, index: slice, image: input, interactive: true, onSlice: (direction) =>
    setSlice((current) => Math.max(0, Math.min(count - 1, current + direction)))};
  const tabs = [["images", "Input, mask & overlay"], ...(hasCompare ? [["compare", "Baseline vs experimental"]] : []),
    ...(showError ? [["error", "Error map"]] : [])];
  const knownVolume = study.dims[2] > 1 && (study.source === "demo" || !!study.affine);
  const format = (value) => Number.isFinite(value) ? value.toFixed(3) : "—";
  const agreement = lo.useMemo(() => study.gt ? null : computeInterModelAgreement(models), [study.gt, models]);
  const isAgreementModel = (model) => !study.gt && !!model && (
    model.metric_type === "inter_model_agreement" ||
    model.metric_type === "prototype_inter_model_overlap" ||
    (!Number.isFinite(model.dice) && agreement && !agreement.empty && (model.id === "baseline" || model.id === "experimental"))
  );
  const metricValues = (model) => {
    if (!model) return {dice: null, iou: null, agreement: false, empty: false};
    if (study.gt) return {dice: model.dice, iou: model.iou, agreement: false, empty: false};
    if (model.metric_type === "inter_model_agreement" || model.metric_type === "prototype_inter_model_overlap") {
      return {dice: model.dice, iou: model.iou, agreement: Number.isFinite(model.dice) && Number.isFinite(model.iou), empty: false};
    }
    if (agreement && (model.id === "baseline" || model.id === "experimental")) {
      return {dice: agreement.dice, iou: agreement.iou, agreement: !agreement.empty, empty: agreement.empty};
    }
    return {dice: null, iou: null, agreement: false, empty: false};
  };
  const showingAgreement = !study.gt && models.some((model) => isAgreementModel(model) && Number.isFinite(metricValues(model).dice));
  const csv = () => dc(new Blob([[
    `${plane}_slice,mask_voxels,reference_voxels,dice`,
    ...Array.from({length: count}, (_, index) =>
      [index + 1, area[index] ?? "", reference[index] ?? "", dice[index] ?? ""].join(",")),
  ].join("\n")], {type: "text/csv;charset=utf-8"}), `neurovision_${plane}_segmentation.csv`);

  return $.jsxs($.Fragment, {children: [
    $.jsx(La, {}),
    $.jsx("div", {className: "study-models mt", children: ["baseline", "experimental"].map((id) => {
      const model = models.find((item) => item.id === id);
      const name = id === "baseline" ? "Baseline U-Net" : "Experimental U-Net (BCE + Dice)";
      const metrics = metricValues(model);
      const summary = !model
        ? "No model mask on this study."
        : metrics.agreement
          ? `Agreement · Dice ${format(metrics.dice)} · IoU ${format(metrics.iou)} (vs. other U-Net)`
          : metrics.empty
            ? "Both masks empty · overlap undefined"
            : study.gt
              ? `Dice ${format(metrics.dice)} · IoU ${format(metrics.iou)}`
              : "No reference mask · Dice — · IoU —";
      return $.jsxs("button", {type: "button", className: "role-card",
        "aria-pressed": selected?.id === id, disabled: !model, onClick: () => setSource(id),
        children: [
          $.jsx("strong", {children: name}),
          $.jsx("span", {className: "chip", children: model ? model.kind === "simulated" ? "Simulated" : "Trained" : "Weights unavailable"}),
          $.jsx("small", {children: summary}),
        ]}, id);
    })}),
    showingAgreement && $.jsx("p", {className: "study-hint", style: {marginTop: 8}, children:
      "No reference mask supplied. Agreement Dice and IoU compare Baseline U-Net vs. Experimental U-Net masks with each other — not ground-truth accuracy."}),
    $.jsxs(Ga, {title: "Segmentation viewer", className: "mt", children: [
      $.jsxs("div", {className: "study-view-bar", children: [
        $.jsx(PlaneChoices, {study, value: plane, onChange: (next) => {
          setPlane(next);
          setSlice(mask ? no(study.dims, mask, next) : Math.floor(describePlane(study.dims,next).count / 2));
        }}),
        $.jsx("div", {className: "seg", role: "group", "aria-label": "Segmentation view",
          children: tabs.map(([id, label])=>$.jsx("button", {type: "button",
            className: shownTab === id ? "on" : "", "aria-pressed": shownTab === id,
            onClick: () => setTab(id), children: label}, id))}),
      ]}),
      $.jsxs("div", {className: "study-tiles", children: [
        shownTab === "images" && $.jsx(Xs, {...sliceView, caption: "MRI input"}),
        shownTab === "images" && mask && $.jsx(Xs, {...sliceView, mask, maskStyle: style, mode: "mask", caption: selectedLabel}),
        shownTab === "images" && mask && $.jsx(Xs, {...sliceView, mask, maskStyle: style, mode: "overlay", caption: "MRI + mask overlay"}),
        shownTab === "images" && selected && study.gt && $.jsx(Xs, {...sliceView, mask: study.gt,
          maskStyle: study.gtStyle || (study.source === "demo" ? "labels" : "binary"), mode: "overlay", caption: "Supplied reference mask"}),
        shownTab === "compare" && models.map((model) => $.jsx(Xs, {...sliceView, mask: model.mask, mode: "overlay", caption: model.name}, model.id)),
        shownTab === "error" && $.jsx(Xs, {...sliceView, mask: errors, maskStyle: "labels", mode: "overlay",
          caption: "Error map · reference only, model only, overlap"}),
      ]}),
      shownTab === "error" && $.jsx("p", {className: "study-hint", children: "Pink: reference only ? yellow: model only ? green: overlap"}),
      $.jsx(SliceStepper, {plane, slice, count, onChange: setSlice}),
    ]}),
    mask && $.jsxs("div", {className: "grid g2 mt", children: [
      $.jsxs(Ga, {title: "Slice-by-slice results", children: [
        $.jsx("h3", {children: selected ? "Model mask area · voxels" : "Reference mask area · voxels"}),
        $.jsx(Ha, {values: area, marker: slice}),
        selected && reference.length > 0 && $.jsxs($.Fragment, {children: [
          $.jsx("h3", {children: "Reference area · voxels"}), $.jsx(Ha, {values: reference, marker: slice}),
          $.jsx("h3", {children: "Dice by slice"}), $.jsx(Ha, {values: dice, marker: slice}),
        ]}),
        $.jsx("p", {className: "study-hint", children: `Slice ${slice + 1}: ${area[slice] || 0} mask voxels`}),
      ]}),
      $.jsxs(Ga, {title: "Metrics and exports", children: [
        models.length > 0 ? $.jsxs("table", {className: "t", children: [
          $.jsx("thead", {children: $.jsx("tr", {children: [
            "Model",
            showingAgreement ? "Dice (agree.)" : "Dice",
            showingAgreement ? "IoU (agree.)" : "IoU",
            "Precision",
            "Recall",
            "Volume",
          ].map(label =>
            $.jsx("th", {children: label}, label))})}),
          $.jsx("tbody", {children: models.map((model) => {
            const metrics = metricValues(model);
            return $.jsxs("tr", {children: [
              $.jsx("td", {children: model.name}),
              $.jsx("td", {children: format(metrics.dice)}, "dice"),
              $.jsx("td", {children: format(metrics.iou)}, "iou"),
              $.jsx("td", {children: study.gt ? format(model.precision) : "—"}, "precision"),
              $.jsx("td", {children: study.gt ? format(model.recall) : "—"}, "recall"),
              $.jsx("td", {children: knownVolume && Number.isFinite(model.volumeMl) ? `${model.volumeMl.toFixed(1)} mL` : "—"}),
            ]}, model.id);
          })}),
        ]}) : $.jsx("p", {children: "A trained mask and matching annotation are required for overlap metrics."}),
        showingAgreement && $.jsx("p", {className: "study-hint", children: "Agreement compares the two U-Net masks with each other; upload a matching mask/seg file for ground-truth metrics."}),
        !knownVolume && $.jsx("p", {className: "study-hint", children: "Physical volume requires a calibrated volume scan."}),
        $.jsxs("div", {className: "row mt", children: [
          $.jsx("button", {className: "btn btn-sm", onClick: () => dc(fc(mask,study.dims,study.spacing,true,study.affine),
            `neurovision_${selected?.id || "reference"}_mask.nii.gz`), children: "Export mask"}),
          $.jsx("button", {className: "btn btn-sm", onClick: csv, children: "Per-slice CSV"}),
        ]}),
      ]}),
    ]}),
  ]});
}
