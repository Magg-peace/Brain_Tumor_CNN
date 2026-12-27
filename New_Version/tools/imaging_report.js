function tT({study, analysis, clsModelId, segModelId, modality, options = {}}) {
  const doc = new tC({unit: "mm", format: "a4"});
  const classifier = analysis.classification.models.find(({id}) => id === clsModelId)
    || analysis.classification.models[0];
  const primary = analysis.classification.models[0];
  const segmenters = analysis.segmentation.models.filter(({kind}) => kind !== "unavailable");
  const segmenter = segmenters.find(({id}) => id === segModelId) || segmenters[0];
  const simulated = analysis.mode === "simulated";
  const hasCam = !!analysis.cam;
  const plane = simulated ? "axial" : analysis.camPlane || "axial";
  const {count: sliceCount} = describePlane(study.dims, plane);
  const modelSlice = simulated ? no(study.dims, study.gt, plane)
    : analysis.camSlice ?? Math.floor(sliceCount / 2);
  const image = study.modalities[modality] || Object.values(study.modalities)[0];
  const outputMask = segmenter?.mask || study.gt;
  const maskLabel = segmenter ? simulated ? "Simulated mask" : "Trained U-Net mask" : "Supplied reference mask";
  const date = new Date();
  const title = study.source === "demo" ? study.name : study.name.replace(/[^a-z0-9 ._-]/gi, "").slice(0, 65);
  let y = 48;

  function header(subtitle) {
    doc.setFillColor(13, 43, 43).rect(0, 0, 210, 34, "F");
    doc.setTextColor("#ffffff").setFont("helvetica", "bold").setFontSize(20).text("NeuroVision AI", 15, 14);
    doc.setFont("helvetica", "normal").setFontSize(10).text(subtitle, 15, 22);
    doc.setFontSize(8).text(date.toISOString().slice(0, 10), 15, 28);
    y = 46;
  }

  function text(message, bold = false, size = 9.5) {
    doc.setTextColor("#142528").setFont("helvetica", bold ? "bold" : "normal").setFontSize(size);
    const lines = doc.splitTextToSize(message, 180);
    doc.text(lines, 15, y);
    y += lines.length * 5 + 2;
  }

  function heading(label) {
    y += 3;
    text(label, true, 12);
  }

  function imageTile(label, plane, slice, px, x, top, mask = null, cam = null) {
    const frame = to({
      dims: study.dims, plane, index: slice, image: px, mask, cam,
      mode: mask ? "overlay" : "original", alpha: .45, camAlpha: .6, maskStyle: "binary",
    }, 1);
    const scale = Math.min(79 / frame.w, 66 / frame.h);
    const width = frame.w * scale;
    const height = frame.h * scale;
    doc.setFillColor("#0a1618").rect(x, top, 86, 68, "F");
    doc.addImage(frame.url, "PNG", x + (86 - width) / 2, top + (68 - height) / 2, width, height);
    doc.setTextColor("#294547").setFont("helvetica", "normal").setFontSize(8.5);
    doc.text(doc.splitTextToSize(label, 85), x, top + 74);
  }

  header("MRI analysis report");
  text(title, true, 13);
  text(simulated ? "Synthetic phantom - simulated scores and overlays" : "Research MRI - single-slice classifier analysis");
  text(`Image grid: ${study.dims.join(" x ")} voxels  |  Report modality: ${modality}`);
  if (analysis.camSlice != null) text(`Model input: ${analysis.inputModality}, ${plane} slice ${modelSlice + 1} of ${sliceCount}`);
  if (study.dims[2] === 1) text("Single slice. Physical tumour volume is unavailable.");
  if (options.classification !== false) {
    heading("Classification");
    if (classifier) {
      const label = en[classifier.pred]?.label || classifier.pred;
      text(`${classifier.name}: ${label} (${(100 * classifier.conf).toFixed(1)}% model score)`, true);
      classifier.probs.forEach((score, index) => {
        const label = en[$t[index]].label;
        doc.setTextColor("#294547").setFontSize(9);
        doc.text(label, 15, y);
        doc.setFillColor("#e4f0ed").rect(63, y - 2.7, 99, 3.4, "F");
        doc.setFillColor("#087d70").rect(63, y - 2.7, 99 * score, 3.4, "F");
        doc.text(`${(score * 100).toFixed(1)}%`, 180, y, {align: "right"});
        y += 6;
      });
    } else text("A trained classifier result is unavailable for this study.");
  }
  if (options.segmentation !== false) {
    heading("Segmentation and reference");
    text(segmenter ? `${maskLabel}: ${segmenter.name}` : "Trained tumour segmentation unavailable for this study.");
    if (study.gt) {
      text(simulated ? "The synthetic volume includes a generated reference mask." : "The uploaded reference mask is an annotation supplied with the scan.");
      if (segmenter?.dice != null && Number.isFinite(segmenter.iou)) {
        text(`Overlap with the reference: Dice ${segmenter.dice.toFixed(3)}, IoU ${segmenter.iou.toFixed(3)}.`);
      }
    } else if (segmenter) {
      const hasBackendAgreement = (segmenter.metric_type === "inter_model_agreement" || segmenter.metric_type === "prototype_inter_model_overlap")
        && Number.isFinite(segmenter.dice) && Number.isFinite(segmenter.iou);
      const agreement = hasBackendAgreement
        ? {empty: false, dice: segmenter.dice, iou: segmenter.iou}
        : computeInterModelAgreement(segmenters);
      if (agreement && !agreement.empty) {
        text(`Inter-model agreement (no reference mask): Dice ${agreement.dice.toFixed(3)}, IoU ${agreement.iou.toFixed(3)} (Baseline vs. Experimental U-Net).`);
      } else if (agreement?.empty) {
        text("No reference mask supplied. Both U-Net masks are empty on this input; inter-model overlap is undefined.");
      } else {
        text("No reference mask supplied. Ground-truth Dice and IoU require a matching mask/seg file.");
      }
    }
  }
  if (options.models !== false && hasCam) {
    heading("Grad-CAM");
    text(`Activation source: ${simulated ? "synthetic demonstration" : primary?.name || "primary classifier"}.`);
    text("The map shows relative contributions to the selected class score. Tumour boundaries require a segmentation mask.");
    const overlap = activationReference(analysis.cam, study.gt);
    if (overlap != null) text(`High-activation intensity inside the supplied annotation: ${(overlap * 100).toFixed(1)}%.`);
  }

  if (options.visuals !== false) {
    doc.addPage();
    header("MRI views and overlays");
    const camImage = study.modalities[analysis.inputModality] || image;
    imageTile(`Original ${plane} slice ${modelSlice + 1}`, plane, modelSlice, camImage, 15, 49);
    if (hasCam) imageTile(`Grad-CAM, ${plane} slice ${modelSlice + 1}`, plane, modelSlice, camImage, 109, 49, null, analysis.cam);
    if (outputMask) imageTile(`${maskLabel}, ${plane} slice ${modelSlice + 1}`, plane, modelSlice, camImage, hasCam ? 15 : 109, hasCam ? 132 : 49, outputMask);
    if (study.dims[2] > 1) {
      const planes = ["axial", "coronal", "sagittal"].filter((view) => view !== plane);
      planes.forEach((plane, index) => {
        const slice = outputMask ? no(study.dims, outputMask, plane) : Math.floor(Xa(study.dims, plane).n / 2);
        if (hasCam && outputMask && index === 1) {
          doc.addPage();
          header("Additional MRI view");
        }
        const x = hasCam && outputMask && index === 0 ? 109 : 15 + index * 94;
        const top = hasCam && outputMask && index === 1 ? 49 : 132;
        imageTile(`${plane[0].toUpperCase() + plane.slice(1)} slice ${slice + 1}`, plane, slice,
          image, x, top, outputMask);
      });
    }
  }
  for (let page = 1; page <= doc.getNumberOfPages(); page++) {
    doc.setPage(page).setFont("helvetica", "normal").setFontSize(8).setTextColor("#506568");
    doc.text("Research and education use only", 15, 289);
    doc.text(`${page} / ${doc.getNumberOfPages()}`, 195, 289, {align: "right"});
  }
  return {doc, name: `NEUROVISION_report_${title.replace(/[^a-z0-9]+/gi, "_").slice(0, 30)}_${date.toISOString().slice(0, 10)}.pdf`};
}
function IntegratedReports() {
  const {study, analysis, notify} = bn();
  const [selection, setSelection] = lo.useState({});
  const [preview, setPreview] = lo.useState(null);
  const [error, setError] = lo.useState("");
  const [options, setOptions] = lo.useState({classification: true, segmentation: true, visuals: true, models: true});

  lo.useEffect(() => {
    setSelection({});
    setPreview(null);
    setError("");
  }, [study?.id, analysis]);
  lo.useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const title = $.jsx(Wa, {title: "Reports", icon: Xr, sub: "Review and export the active study."});
  if (!study || !analysis) return $.jsxs("div", {className: "page report-page", children: [title, $.jsx(IntegratedEmptyStudy, {})]});

  const {models} = analysis.classification;
  const segmenters = analysis.segmentation.models.filter((item) => item.kind !== "unavailable");
  const classifier = models.find((item) => item.id === selection.classifier) || models[0];
  const segmenter = segmenters.find((item) => item.id === selection.segmenter) || segmenters[0];
  const modality = selection.modality || analysis.inputModality || Object.keys(study.modalities)[0];
  const mask = segmenter?.mask || study.gt;
  const sections = [
    ["classification", "Class scores", !!classifier],
    ["segmentation", "Segmentation and reference", true],
    ["visuals", "MRI views and overlays", true],
    ["models", "Model details", !!classifier || !!segmenter],
  ];
  const include = Object.fromEntries(sections.map(([key, , enabled]) => [key, options[key] && enabled]));

  const generate = (download) => {
    setError("");
    try {
      const {doc, name} = tT({
        study, analysis, clsModelId: classifier?.id, segModelId: segmenter?.id,
        modality, options: include,
      });
      const pdf = doc.output("blob");
      if (download) {
        dc(pdf, name);
        notify("PDF report prepared.");
      } else {
        setPreview(URL.createObjectURL(pdf));
      }
    } catch (failure) {
      setError(failure.message);
    }
  };

  const select = (label, key, value, choices) => $.jsxs("label", {
    className: "report-field",
    children: [$.jsx("span", {children: label}), $.jsx("select", {
      value, onChange: ({target}) => setSelection((current) => ({...current, [key]: target.value})),
      children: choices.map(([id, name]) => $.jsx("option", {value: id, children: name}, id)),
    })],
  });

  return $.jsxs("div", {className: "page report-page", children: [
    title,
    $.jsxs("div", {className: "report-context", children: [
      $.jsx(IntegratedStudySelector, {}),
      $.jsxs("div", {children: [
        $.jsx("strong", {children: study.source === "demo" ? "Synthetic study" : study.name}),
        $.jsx("small", {children: analysis.inputModality ?
          `${analysis.inputModality} · axial slice ${analysis.camSlice + 1} of ${study.dims[2]}` :
          `${study.dims[2]} ${study.dims[2] === 1 ? "slice" : "slices"}`}),
      ]}),
    ]}),
    $.jsxs(Ga, {title: "PDF options", children: [
      $.jsxs("div", {className: "report-options", children: [
        $.jsxs("fieldset", {children: [
          $.jsx("legend", {children: "Include in the report"}),
          ...sections.map(([key, label, enabled]) => $.jsxs("label", {className: "report-check", children: [
            $.jsx("input", {type: "checkbox", checked: include[key], disabled: !enabled,
              onChange: ({target}) => setOptions((current) => ({...current, [key]: target.checked}))}),
            $.jsx("span", {children: label}),
          ]}, key)),
        ]}),
        $.jsxs("div", {className: "report-fields", children: [
          select("Image modality", "modality", modality, Object.keys(study.modalities).map((key) => [key, key])),
          classifier && select("Classifier", "classifier", classifier.id, models.map(({id, name}) => [id, name])),
          segmenters.length > 1 && select("Segmentation model", "segmenter", segmenter.id, segmenters.map(({id, name}) => [id, name])),
          $.jsx("p", {className: "report-note", children: segmenter ? segmenter.name :
            study.gt ? "A supplied reference mask is available for the report." : "This study has no segmentation mask."}),
        ]}),
      ]}),
      error && $.jsx("p", {className: "callout bad", role: "alert", children: "Could not generate PDF. " + error}),
      $.jsxs("div", {className: "row report-actions", children: [
        $.jsx("button", {className: "btn btn-primary", type: "button", onClick: () => generate(true), children: "Download PDF"}),
        $.jsx("button", {className: "btn", type: "button", onClick: () => generate(false), children: "Preview PDF"}),
        $.jsx("details", {className: "report-exports", children: [
          $.jsx("summary", {children: "Other downloads"}),
          $.jsx("button", {className: "btn btn-sm", onClick: () => dc(new Blob([
            pc({study, analysis: {...analysis, segmentation: {...analysis.segmentation, models: segmenters}},
              results: null})], {type: "application/json"}), "neurovision_results.json"), children: "Results JSON"}),
          mask && $.jsx("button", {className: "btn btn-sm", onClick: () =>
            dc(fc(mask, study.dims, study.spacing, true, study.affine), `${segmenter?.id || "reference"}_mask.nii.gz`),
          children: segmenter ? "Model mask" : "Reference mask"}),
        ]}),
      ]}),
    ]}),
    preview && $.jsx(Ga, {title: "PDF preview", className: "mt", children:
      $.jsx("iframe", {className: "report-preview", title: "Generated PDF preview", src: preview})}),
  ]});
}
