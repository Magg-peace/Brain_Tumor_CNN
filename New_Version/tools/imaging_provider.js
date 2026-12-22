function gn({children}) {
  // The reference bundle provides the MRI parser, phantom generator, renderer,
  // and its mathematical helpers. This provider owns the account integration.
  const [role, setRole] = _n.useState(() => document.querySelector('meta[name="workspace-role"]').content);
  const [gateOpen, setGateOpen] = _n.useState(false);
  const [study, setStudy] = _n.useState(null);
  const [analysis, setAnalysis] = _n.useState(null);
  const [status, setStatus] = _n.useState("idle");
  const [error, setError] = _n.useState("");
  const [files, setFiles] = _n.useState([]);
  const [backend, setBackend] = _n.useState(null);
  const [results, setResults] = _n.useState(dn);
  const [toast, setToast] = _n.useState(null);
  const [saved, setSaved] = _n.useState(null);
  const [uploaded, setUploaded] = _n.useState(null);
  const [saving, setSaving] = _n.useState(false);
  const cache = _n.useRef(new Map());
  const sequence = _n.useRef(0);
  const toastTimer = _n.useRef(null);

  const notify = _n.useCallback((message) => {
    setToast(message);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3800);
  }, []);

  const changeRole = async (choice) => {
    try {
      await workspaceRequest("/api/role", {role: choice});
      setRole(choice);
      setGateOpen(false);
    } catch (failure) {
      notify(failure.message);
    }
  };

  const loadSample = _n.useCallback((key) => {
    const revision = ++sequence.current;
    setStatus("running");
    setError("");
    setFiles([]);
    setSaved(null);
    setTimeout(() => {
      if (revision !== sequence.current) return;
      try {
        const sample = Q.find((item) => item.id === key) || Q[0];
        if (!cache.current.has(sample.id)) {
          const volume = Ot({tumorClass: sample.id, seed: sample.seed});
          cache.current.set(sample.id, [volume, Yt(volume)]);
        }
        const [volume, output] = cache.current.get(sample.id);
        setStudy(volume);
        setAnalysis(output);
        setStatus("ready");
      } catch (failure) {
        setError(failure.message);
        setStatus("error");
      }
    }, 30);
  }, []);

  const runAnalysis = (volume, modality, index, plane = "axial", environment = backend) => {
    const revision = ++sequence.current;
    const previous = uploaded?.study === volume ? uploaded : null;
    setStatus("running");
    setAnalysis(previous?.analysis || null);
    setError("");
    setSaved(previous?.saved || null);
    setTimeout(async () => {
      if (revision !== sequence.current) return;
      try {
        const blank = new Uint8Array(volume.dims.reduce((size, axis) => size * axis, 1));
        const masks = ["baseline", "experimental"].map((id) => ({
          id, name: "Trained mask unavailable", kind: "unavailable", mask: blank,
        }));
        const local = previous?.analysis || Xt(volume, masks, {
          mode: "viewer", classification: {available: false, models: []}, cam: null,
          geom: null, subVolumes: null,
        });
        setAnalysis(local);
        if (!previous) setUploaded({study: volume, analysis: local, saved: null});
        if (environment?.status !== "ok" || volume.hasPHI) {
          setStatus("ready");
          if (volume.hasPHI) notify("DICOM identifiers detected. Analysis stayed in the local viewer.");
          return;
        }
        try {
          const output = await uploadInference(volume, environment, modality, index, plane);
          if (revision !== sequence.current) return;
          const segmenters = local.segmentation.models.map((model) => output.segmentation[model.id] || model);
          const merged = Xt(volume, segmenters, {
            mode: "live", classification: output.classification, cam: output.cam, geom: null, subVolumes: null,
          });
          merged.segLive = segmenters.some((model) => model.kind === "live");
          merged.camSlice = output.index;
          merged.camPlane = output.plane;
          merged.inputModality = output.modality;
          merged.notes = output.notes;
          setAnalysis(merged);
          setSaved(output.study.id);
          setUploaded({study: volume, analysis: merged, saved: output.study.id});
          notify("Analysis complete and saved to your study records.");
        } catch (failure) {
          if (revision !== sequence.current) return;
          setAnalysis(local);
          notify(failure.message + " The viewer remains available.");
        }
        setStatus("ready");
      } catch (failure) {
        if (revision !== sequence.current) return;
        setError(failure.message);
        setStatus("error");
      }
    }, 30);
  };

  const loadUpload = async (volume, selectedFiles) => {
    setStudy(volume);
    setFiles(selectedFiles);
    const modality = preferredModality(volume);
    if (backend) {
      runAnalysis(volume, modality, centerSlice(volume, modality));
      return;
    }
    const revision = ++sequence.current;
    setStatus("running");
    setAnalysis(null);
    setSaved(null);
    const environment = await rn();
    if (revision !== sequence.current) return;
    setBackend(environment);
    runAnalysis(volume, modality, centerSlice(volume, modality), "axial", environment);
  };

  const saveSample = async () => {
    if (saving || saved || study?.source !== "demo" || !analysis) return;
    const revision = sequence.current;
    setSaving(true);
    try {
      const response = await workspaceRequest("/api/imaging/sample", {
        sample: study.tumorClass, scores: analysis.classification.models[0].probs,
      });
      if (revision === sequence.current) setSaved(response.study.id);
      notify("Simulated analysis saved to your study records.");
    } catch (failure) {
      notify(failure.message);
    } finally {
      setSaving(false);
    }
  };

  _n.useEffect(() => {
    let mounted = true;
    const example = new URLSearchParams(location.search).get("sample");
    if (Q.some((item) => item.id === example)) loadSample(example);
    rn().then((result) => { if (mounted) setBackend(result); });
    ln().then((result) => { if (mounted) setResults(result); });
    return () => {
      mounted = false;
      ++sequence.current;
      clearTimeout(toastTimer.current);
    };
  }, [loadSample]);

  _n.useEffect(() => {
    if (window.parent === window || !document.body.classList.contains("embedded-imaging")) return;
    const routes = new Set(["upload", "viewer", "classification", "segmentation", "3d", "gradcam", "results", "reports", "education"]);
    const roles = new Set(["doctor", "medres", "ml", "student", "faculty", "visitor"]);
    const syncWorkspace = (event) => {
      if (event.source !== window.parent || event.origin !== location.origin ||
          event.data?.type !== "neurovision:workspace") return;
      if (roles.has(event.data.role)) setRole(event.data.role);
      if (routes.has(event.data.tool) && location.hash !== "#/" + event.data.tool) {
        location.hash = "/" + event.data.tool;
      }
    };
    window.addEventListener("message", syncWorkspace);
    return () => window.removeEventListener("message", syncWorkspace);
  }, []);

  const value = {
    role, setRole: changeRole, gateOpen, openGate: () => setGateOpen(true), closeGate: () => setGateOpen(false),
    study, analysis, status, error, files, backend, results, toast, notify, loadSample, loadUpload,
    uploaded, restoreUpload: () => {
      if (!uploaded) return;
      ++sequence.current;
      setStudy(uploaded.study);
      setAnalysis(uploaded.analysis);
      setSaved(uploaded.saved);
      setError("");
      setStatus("ready");
    },
    rerun: (modality, index, plane) => runAnalysis(study, modality, index, plane), saved, saving, saveSample,
  };
  return (0, vn.jsx)(yn.Provider, {value, children});
}

function IntegratedLocation() {
  const {pathname} = _e();
  lo.useEffect(() => {
    if (window.parent !== window && document.body.classList.contains("embedded-imaging")) {
      window.parent.postMessage({type: "neurovision:tool", tool: pathname.slice(1)}, location.origin);
    }
  }, [pathname]);
  return null;
}

function IntegratedStudyControls() {
  const {study, analysis, status, backend, rerun} = bn();
  const defaultModality = study ? preferredModality(study) : "";
  const [plane, setPlane] = lo.useState("axial");
  const [modality, setModality] = lo.useState(defaultModality);
  const [slice, setSlice] = lo.useState(0);
  lo.useEffect(() => {
    if (!study) return;
    const view = analysis?.camPlane || "axial";
    const channel = analysis?.inputModality || defaultModality;
    setPlane(view);
    setModality(channel);
    setSlice(analysis?.camSlice ?? centerSlice(study, channel, view));
  }, [study?.id, defaultModality, analysis?.camPlane, analysis?.camSlice, analysis?.inputModality]);
  if (!study || study.source === "demo" || study.hasPHI || !backend?.classifiers.length || !modality) return null;
  return $.jsxs("form", {
    className: "integrated-controls card",
    onSubmit: (event) => { event.preventDefault(); rerun(modality, slice, plane); },
    children: [
      $.jsx("strong", {children: "Analyze an MRI slice"}),
      $.jsx(PlaneChoices, {study, value: plane, onChange: (next) => {
        setPlane(next);
        setSlice(centerSlice(study, modality, next));
      }}),
      $.jsxs("label", {children: ["Modality ", $.jsx("select", {
        value: modality, onChange: (event) => setModality(event.target.value),
        children: Object.keys(study.modalities).map((name) => $.jsx("option", {value: name, children: name}, name)),
      })]}),
      $.jsx(SliceStepper, {plane, slice, count: describePlane(study.dims, plane).count, onChange: setSlice}),
      $.jsx("button", {type: "submit", className: "btn btn-primary", disabled: status === "running",
        children: status === "running" ? "Analyzing?" : "Run analysis"}),
    ],
  });
}

function IntegratedAccountActions() {
  const {study, status, saved, saving, saveSample} = bn();
  if (!saved && study?.source !== "demo") return null;
  const embedded = document.body.classList.contains("embedded-imaging");
  return $.jsxs("div", {
    className: "integrated-account",
    children: [
      study?.source === "demo" && status === "ready" && $.jsx("button", {
        className: "btn btn-sm", onClick: saveSample, disabled: saving || !!saved,
        children: saved ? "Sample saved" : saving ? "Saving…" : "Save sample result",
      }),
      saved && (embedded ? $.jsx("button", {
        type: "button", className: "btn btn-sm", children: "Open saved result",
        onClick: () => window.parent.postMessage({type: "neurovision:records", study: saved}, location.origin),
      }) : $.jsx("a", {href: saved ? `/workspace?study=${saved}` : "/workspace?open=records",
        className: "btn btn-sm", children: "Open saved result"})),
    ],
  });
}


function IntegratedStudySelector() {
  const {study, uploaded, status, loadSample, restoreUpload} = bn();
  const selected = study?.source === "upload" ? "upload" : study?.tumorClass || "";
  return $.jsxs("label", {
    className: "study-selector",
    children: [
      $.jsx("span", {children: "Study"}),
      $.jsxs("select", {
        value: selected, disabled: status === "running",
        onChange: ({target}) => target.value === "upload" ? restoreUpload() : loadSample(target.value),
        children: [
          $.jsx("option", {value: "", disabled: true, children: "Choose a study"}),
          uploaded && $.jsx("option", {value: "upload", children: "Uploaded ? " + uploaded.study.name}),
          $.jsx("optgroup", {label: "Synthetic studies", children: Q.map(({id, label}) =>
            $.jsx("option", {value: id, children: label}, id))}),
        ],
      }),
    ],
  });
}

function IntegratedEmptyStudy() {
  const {status, error, loadSample} = bn();
  if (status === "running") return $.jsx(Ga, {
    children: $.jsxs("div", {className: "empty", role: "status", children: [
      $.jsx(Ci, {className: "spin", size: 28}), "Preparing study?",
    ]}),
  });
  return $.jsxs(Ga, {children: [
    $.jsx("h2", {children: error ? "Could not open the study" : "Open an MRI study"}),
    $.jsx("p", {children: error || "Upload a scan to use your images throughout the viewer, analysis, and reports."}),
    $.jsxs("div", {className: "row mt", children: [
      $.jsx(yt, {to: "/upload", className: "btn btn-primary", children: "Upload MRI"}),
      $.jsx("button", {type: "button", className: "btn", onClick: () => loadSample("glioma"), children: "Try a synthetic study"}),
    ]}),
  ]});
}

function IntegratedLearning() {
  const {role} = bn();
  const guide = getRoleGuide(role);
  return $.jsxs("div", {className: "page", children: [
    $.jsx(Wa, {title: guide.title, icon: ci, sub: guide.intro}),
    $.jsxs(Ga, {children: [
      $.jsx("span", {className: "chip cyan", children: guide.depth}),
      $.jsx("div", {className: "learning-chapters", children: guide.chapters.map(([title, summary, detail]) =>
        $.jsxs("details", {children: [$.jsx("summary", {children: title}), $.jsx("p", {children: summary}),
          $.jsx("p", {className: "learning-detail", children: detail})]}, title))}),
      $.jsx(yt, {to: "/" + guide.tool, className: "btn btn-primary mt", children: guide.action}),
    ]}),
  ]});
}

function IntegratedViewerTools({plane, index, modality, mask, maskSource}) {
  const {study, analysis, backend, status, rerun} = bn();
  const applied = study.source === "upload" && analysis?.mode === "live" &&
    analysis.camSlice === index && analysis.camPlane === plane && modality === analysis.inputModality;
  const ranges = lo.useMemo(() => referenceRanges(mask, study.dims), [mask, study]);
  return $.jsxs(Ga, {className: "viewer-context", children: [
    $.jsx("h3", {children: "Active study"}),
    $.jsx("p", {children: study.source === "demo" ? "Synthetic study · simulated outputs" : study.name}),
    ranges ? $.jsx("p", {children: `${maskSource} spans axial ${ranges[2]}, coronal ${ranges[1]}, sagittal ${ranges[0]} in the displayed grid.`})
      : $.jsx("p", {children: "A region outline requires a reference mask or trained segmentation."}),
    $.jsx(IntegratedRoleNote, {topic: "viewer"}),
    study.source === "upload" && backend?.classifiers.length > 0 && !study.hasPHI && $.jsxs("div", {
      className: "row mt",
      children: [
        $.jsx("button", {className: "btn btn-primary", disabled: status === "running", onClick: () => rerun(modality, index, plane),
          children: status === "running" ? "Analyzing…" : `Analyze ${plane} slice ${index + 1}`}),
        applied && analysis.cam && $.jsx(yt, {to: "/gradcam", className: "btn", children: "View this slice’s Grad-CAM"}),
      ],
    }),
  ]});
}

function IntegratedRoleNote({topic}) {
  const {role} = bn();
  const guide = getRoleGuide(role);
  const [title, summary, detail] = guide.chapters[topic === "gradcam" ? 1 : 0];
  return $.jsxs("details", {className: "role-note", children: [
    $.jsx("summary", {children: title}),
    $.jsx("p", {children: summary}),
    $.jsx("p", {className: "learning-detail", children: detail}),
    $.jsx(yt, {to: "/education", children: "More role-specific resources"}),
  ]});
}

let ImagingRouteBoundary;
function IntegratedMRIOutlet({route}) {
  ImagingRouteBoundary ??= class extends lo.Component {
    state = {failed: false};

    static getDerivedStateFromError() {
      return {failed: true};
    }

    componentDidCatch(error) {
      console.error("MRI tool render error", error);
    }

    render() {
      if (!this.state.failed) return this.props.children;
      return $.jsxs("section", {className: "page", role: "alert", children: [
        $.jsx("h2", {children: "This MRI tool could not open"}),
        $.jsx("p", {children: "Your study is still available. Try this tool again or return to the MRI Viewer."}),
        $.jsxs("div", {className: "row mt", children: [
          $.jsx("button", {className: "btn btn-primary", onClick: () => this.setState({failed: false}), children: "Try again"}),
          $.jsx(yt, {to: "/viewer", className: "btn", children: "MRI Viewer"}),
        ]}),
      ]});
    }
  };
  return $.jsx(ImagingRouteBoundary, {children: $.jsx(Ie, {})}, route);
}
