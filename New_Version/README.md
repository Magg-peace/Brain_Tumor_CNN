# NeuroVision AI

A Windows-friendly local research workspace for MRI visualization and explainability. It combines the supplied NeuroVision HTML tools with an account dashboard and a SQLite study history.

## Run locally

From this directory in PowerShell:

```powershell
python app.py
```

Open [NeuroVision AI](http://127.0.0.1:8000). On a new installation, install `requirements.txt` for the account dashboard and browser viewer, or `requirements-model.txt` for local model inference. A project-local `.runtime` directory is supported and takes precedence over system packages when present.

## Upload and analyze a study

1. Sign in and select **Upload MRI study**, or open **MRI workspace** from the sidebar.
2. Choose de-identified NIfTI-1 (`.nii` or `.nii.gz`), uncompressed grayscale DICOM slices, a PNG/JPEG image or ordered stack, or a ZIP containing those files. The portal supports 4-channel NIfTI in BraTS modality order and separate files named by modality. Include a matching NIfTI or image mask with `mask` or `seg` in the filename to calculate overlap metrics.
3. Load the study. The browser opens it for preview and initially analyzes one axial slice when a classifier is connected. Use **Tumour Classification** or **Grad-CAM** to select a plane, modality, and slice and run the models again. Each live Grad-CAM map is tied to that selection.
4. Explore axial, coronal and sagittal views, side-by-side comparisons, windowing, animation, volume and surface rendering, and Grad-CAM. A single image has one axial view. The 3D viewer requires WebGL and a multi-slice study.
5. Use **Download Reports** for PDF, result JSON, and mask exports. Use **Analysis Results** for per-study results, metrics, and training curves. **Study records** contains results saved to your account, with a JSON export for each entry.

Open the [example glioma volume](http://127.0.0.1:8000/workspace?open=imaging&tool=viewer&sample=glioma) to try all three planes, cine, mask display, and modality comparison. Its [segmentation page](http://127.0.0.1:8000/workspace?open=imaging&tool=segmentation&sample=glioma) includes simulated U-Net comparisons, reference-based error maps, per-slice Dice, and mask and CSV exports.

The browser viewer accepts up to 256 MB and 2,048 files per study. A volume can contain up to 24 million voxels, with at most 512 per axis. Cardinal NIfTI and parallel DICOM series are oriented to RAS when sufficient geometry is present. Oblique or unspecified axes stay in the stored grid. References that do not match the primary grid are skipped. Mask exports preserve the viewer affine when the scan supplies one. Coordinate metadata is omitted for images without a verified affine. DICOM series with detected identifying tags stay in the local viewer.

## Model files and provenance

Four classifier checkpoints were recovered from `results-20261107T122011Z-1-001.zip` and placed in `models/`.

- `mobilenetv2_finetuned_best.keras` drives primary classification and Grad-CAM.
- `mobilenetv2_brain_tumor_best.keras`, `efficientnetb0_brain_tumor_best.keras`, and `brain_tumor_cnn_best.keras` provide comparison scores.
- Scans are resized to 224 × 224. MobileNetV2 and the custom CNN receive [0, 1] RGB, and EfficientNetB0 receives [0, 255] RGB, consistent with the final dataset audit. The outputs use the notebook’s glioma, meningioma, no tumour, and pituitary class order.

The U-Net page supports two optional weights files in `models/`: `best_unet.weights.h5` and `experimental_unet_dice_bce.weights.h5`. They were referenced in the notebooks but were absent from the recovered archive. When present, the app uses the notebook’s 512 × 512 binary U-Net architecture with a FLAIR input. Synthetic samples and supplied reference masks remain available without these weights. Uploaded scans never receive a synthetic or intensity-based tumour outline.

Set `NEUROVISION_MODEL` to override the primary checkpoint location. Comparison and U-Net files are loaded from the same directory. If you replace a checkpoint, restart the app to clear cached models.

## Accounts and stored results

Accounts, password hashes, sessions, sign-in activity, and each user’s result summaries are stored in Supabase when `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are set in `.env`. Otherwise SQLite creates `instance/neurovision.sqlite3`. Run `supabase/schema.sql` once in the Supabase SQL editor before the first cloud sign-in. Passwords are stored as hashes. Completed model runs save automatically. Synthetic examples can be saved with **Save sample result** and are marked as simulated. Base64 overlays, original files, filenames, and DICOM metadata stay out of the database. Live previews remain with the open imaging tab.

In local mode **Forgot password** sends a one-time link to the newest message in `instance/outbox/`. Links expire after 30 minutes. For SMTP delivery configure `SMTP_HOST`, `SMTP_PORT` (STARTTLS, default 587), `SMTP_FROM`, and optional `SMTP_USER` and `SMTP_PASSWORD`. Set `NEUROVISION_URL` when the canonical URL differs from the local app address.

## Reference source

The imaging bundle is adapted from the supplied HTML. To reapply the integration to the same reference file, run:

```powershell
python tools/build_imaging.py "C:\Users\Admin\Downloads\NEUROVISION_AI_demo (2).html"
```

The app is an academic research and education tool. The live classifiers return scores for one selected 2D image at a time.
