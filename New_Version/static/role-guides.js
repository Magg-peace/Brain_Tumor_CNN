export const roleGuides = {
  doctor: {
    title: "MRI review guide",
    depth: "Clinical review",
    intro: "Review the source scan, annotation, and classifier output in the same study.",
    chapters: [
      ["Review the source before the overlay", "Open the MRI viewer in tri-planar mode for a volume. Switch to Original MRI to check the selected sequence and slice before comparing any colour overlay.", "Document the sequence, plane, and slice number alongside the output. Use a supplied reference mask or trained segmentation to review boundaries."],
      ["Read the class scores", "Check the four scores for the selected slice and compare the models if they disagree.", "The classifier was evaluated on an image-level split. A high score for one slice does not establish a study-level diagnosis."],
      ["Compare model focus with the annotation", "Use Grad-CAM to inspect the classifier input slice and compare it with the supplied annotation.", "Keep the image, activation map, and segmentation boundary separate in your review. The heatmap can spread beyond the annotated region."],
    ],
    tool: "viewer", action: "Open MRI viewer",
  },
  medres: {
    title: "Imaging research guide",
    depth: "Segmentation and reproducibility",
    intro: "Inspect image alignment, compare masks and trace results back to their source study.",
    chapters: [
      ["Check the image and mask grid", "Confirm the image and reference mask represent the same acquisition and spatial grid. Review the annotation in multiple planes before measuring overlap.", "Equal array dimensions alone do not establish co-registration. Check voxel spacing, orientation, and where the annotation falls on successive slices."],
      ["Compare overlap and boundary errors", "Dice and IoU compare a predicted mask with a supplied reference mask. A case needs both masks to produce a comparison.", "Inspect false-positive and false-negative regions alongside summary scores. Record the U-Net variant, source sequence, and mask threshold before comparing runs."],
      ["Export a reproducible result", "Export the report and result JSON after confirming the study and model selections.", "For independent validation, separate people across splits and describe how studies and reference annotations were selected."],
    ],
    tool: "segmentation", action: "Open mask comparison",
  },
  ml: {
    title: "Model and explainability guide",
    depth: "Technical",
    intro: "Trace model inputs and distinguish classification, attribution, and segmentation outputs.",
    chapters: [
      ["Reproduce the classifier input", "The four classifiers use a grayscale slice expanded to RGB and resized to 224 × 224. The project scales MobileNetV2 and the custom CNN to [0, 1] and passes [0, 255] values to EfficientNetB0.", "Log the input modality and slice index. Compare preprocessing with the notebook before attributing score changes to the model."],
      ["Interpret the Grad-CAM computation", "The fine-tuned MobileNetV2 uses gradients for the selected class to weight its final convolutional feature maps. The display interpolates the resulting coarse activation grid back to the model input slice.", "When a reference mask is present, inspect the fraction of high-activation intensity within it. This is a descriptive attribution check and is distinct from Dice or IoU."],
      ["Evaluate generalization", "Review the held-out image-level confusion matrix and compare the four model scores before choosing an experiment.", "Re-evaluate on patient-separated and external datasets. Keep model selection separate from the final evaluation and compare errors by class and acquisition."],
    ],
    tool: "results", action: "Open model results",
  },
  student: {
    title: "Learn with MRI",
    depth: "Guided practice",
    intro: "Build intuition with a sample volume and compare three ways of looking at the same scan.",
    chapters: [
      ["Explore the three planes", "Axial slices run across the head. Coronal slices divide front and back. Sagittal slices divide left and right. Choose a sample volume and step forward and back in each plane.", "Find one landmark and follow it through several slices. Notice which slider changes its appearance in each view."],
      ["Compare a mask and a heatmap", "A reference mask is a marked region from the supplied study. Grad-CAM shows which image regions contributed to a classifier score.", "Switch between the original image, reference overlay, and heatmap. Compare where the coloured regions begin and end."],
      ["Read a result together", "Open the classifier result and note the predicted label, source image, and score.", "Try explaining in one sentence what the model measured and in a second sentence what information is still needed."],
    ],
    tool: "viewer", action: "Explore the MRI viewer",
  },
  faculty: {
    title: "Evaluation and methodology guide",
    depth: "Academic review",
    intro: "Review the project’s data flow, evaluation scope, and evidence behind each output.",
    chapters: [
      ["Trace one study end to end", "Open a study, inspect the selected image, record the classifier scores, compare Grad-CAM, and export the report.", "Use the result record to check which parts are simulated, which use a trained checkpoint, and which come from an uploaded annotation."],
      ["Assess the evaluation split", "The reference classifier results come from an image-level holdout reported in the project notebooks.", "Check patient separation, duplicate handling, model selection, and external evaluation before drawing conclusions about generalization."],
      ["Review reproducibility", "Compare saved outputs with the selected slice, modality, model, and reference mask.", "Ask for checkpoint provenance and a reproducible evaluation protocol before comparing the project with other results."],
    ],
    tool: "results", action: "Review evaluation results",
  },
  visitor: {
    title: "Getting started with brain MRI",
    depth: "Plain language",
    intro: "Use a sample to see what the pictures, highlights, and model scores mean.",
    chapters: [
      ["What is an MRI slice?", "A study can contain a stack of pictures through the head. Move the slice control to see a different picture.", "Start with a sample volume. Switch views and notice how the same shape looks different from another direction."],
      ["What does a colour highlight mean?", "A reference outline is an annotation included with a study. A model heatmap shows where the program focused when producing a score.", "Use Original MRI to see the picture by itself, then turn on an overlay to compare."],
      ["What does a score tell me?", "The program compares the selected picture with the categories it learned.", "A report records the program’s output for the selected picture. It is a research and education result."],
    ],
    tool: "viewer", action: "Try the MRI viewer",
  },
};

export function getRoleGuide(role) {
  return roleGuides[role] || roleGuides.visitor;
}
