"""Inference transport for the browser MRI viewer.

The viewer keeps the source files, metadata and reference masks locally.
The model server receives a display-oriented grayscale slice or volume.
"""
import base64
from functools import lru_cache
import math
import re
from threading import Lock

import numpy as np
from PIL import Image

from inference import LABELS, load_models, primary_outputs

MODELS = (
    ("mnv2ft", "Fine-tuned MobileNetV2", "mobilenetv2_finetuned_best.keras", 255),
    ("mnv2", "MobileNetV2", "mobilenetv2_brain_tumor_best.keras", 255),
    ("effnet", "EfficientNetB0", "efficientnetb0_brain_tumor_best.keras", 1),
    ("cnn", "Custom CNN (baseline)", "brain_tumor_cnn_best.keras", 255),
)
CLASS_KEYS = ("glioma", "meningioma", "notumor", "pituitary")
SEGMENTERS = {
    "baseline": ("Baseline U-Net", "Dice loss", "best_unet.weights.h5"),
    "experimental": ("Experimental U-Net", "BCE + Dice", "experimental_unet_dice_bce.weights.h5"),
}
PLANE_AXES = {"axial": 0, "coronal": 1, "sagittal": 2}
MODALITIES = {"FLAIR", "T1", "T1gd", "T2"}
MAX_VOXELS = 24_000_000
PREDICTION_LOCK = Lock()


def volume_metadata(meta):
    dims = meta.get("dims")
    if not isinstance(dims, list) or len(dims) != 3 or any(
        type(v) is not int or not 1 <= v <= 512 for v in dims
    ) or math.prod(dims) > MAX_VOXELS:
        raise ValueError("Choose a volume with up to 24 million voxels and at most 512 per axis.")
    modality, index = meta.get("modality"), meta.get("slice")
    plane = meta.get("plane", "axial")
    orientation = meta.get("pixel_order", "stored")
    if (
        not isinstance(modality, str) or modality not in MODALITIES
        or not isinstance(plane, str) or plane not in PLANE_AXES
        or (dims[2] == 1 and plane != "axial")
        or type(index) is not int or not 0 <= index < dims[::-1][PLANE_AXES[plane]]
        or orientation not in ("display", "stored")
    ):
        raise ValueError("Choose a valid MRI modality, plane, and slice.")
    return dims, modality, index, plane, orientation


def plane_shape(dims, plane):
    return tuple(size for axis, size in enumerate(reversed(dims)) if axis != PLANE_AXES[plane])


def heatmap_on_study(heat, dims, plane, index):
    rows, columns = plane_shape(dims, plane)
    resized = heat.resize((columns, rows), Image.Resampling.BILINEAR)
    volume = np.zeros(tuple(reversed(dims)), dtype=np.uint8)
    np.moveaxis(volume, PLANE_AXES[plane], 0)[index] = np.flipud(np.asarray(resized))
    return volume


def read_volume(upload, shape):
    expected = math.prod(shape)
    raw = upload.stream.read(expected + 1)
    if len(raw) != expected:
        raise ValueError("The uploaded voxel count does not match the study dimensions.")
    return np.frombuffer(raw, dtype=np.uint8).reshape(shape)


def payload(array):
    return base64.b64encode(array.tobytes()).decode("ascii")


@lru_cache(maxsize=4)
def load_classifier(path):
    import tensorflow as tf

    model = tf.keras.models.load_model(path, compile=False, safe_mode=True)
    if model.input_shape[1:] != (224, 224, 3) or model.output_shape[-1] != 4:
        raise RuntimeError("Unexpected classifier dimensions.")
    return model


@lru_cache(maxsize=2)
def load_segmenter(path):
    import tensorflow as tf

    layers = tf.keras.layers
    inputs = layers.Input((512, 512, 1))

    def block(image, filters):
        for _ in range(2):
            image = layers.Conv2D(filters, 3, padding="same", kernel_initializer="he_normal")(image)
            image = layers.BatchNormalization()(image)
            image = layers.Activation("relu")(image)
        return image

    image, skips = inputs, []
    for filters in (16, 32, 64, 128):
        image = block(image, filters)
        skips.append(image)
        image = layers.MaxPooling2D((2, 2))(image)
    image = block(image, 256)
    for filters, skip in zip((128, 64, 32, 16), reversed(skips)):
        image = layers.UpSampling2D((2, 2))(image)
        image = block(layers.Concatenate()([image, skip]), filters)
    outputs = layers.Conv2D(1, 1, activation="sigmoid", name="segmentation_output")(image)
    model = tf.keras.Model(inputs, outputs, name="Brain_Tumor_U_Net")
    model.load_weights(path)
    return model


def predict_mask(volume, model):
    masks = np.zeros_like(volume)
    for index, image in enumerate(volume):
        if not image.any():
            continue
        pixels = Image.fromarray(np.flipud(image)).resize((512, 512), Image.Resampling.BILINEAR)
        array = np.asarray(pixels, dtype=np.float32)
        low, high = np.percentile(array, (1, 99))
        if high > low:
            array = np.clip((array - low) / (high - low), 0.0, 1.0)
        else:
            array = np.zeros_like(array)
        model_input = array[None, ..., None]
        scores = model(model_input, training=False)[0, ..., 0].numpy()
        if not np.isfinite(scores).all():
            raise RuntimeError("U-Net returned invalid scores.")
        mask = Image.fromarray(np.uint8(scores >= .5) * 3)
        masks[index] = np.flipud(np.asarray(mask.resize((image.shape[1], image.shape[0]), Image.Resampling.NEAREST)))
    return masks


def analyze(pixels, flair, dims, modality, index, checkpoint, logger, plane="axial"):
    depth = dims[2]
    slice_count = dims[::-1][PLANE_AXES[plane]]
    image = Image.fromarray(pixels).convert("RGB").resize((224, 224), Image.Resampling.NEAREST)
    rgb = np.asarray(image, dtype=np.float32)[None]
    results, masks, cam, notes = [], {}, None, []
    with PREDICTION_LOCK:
        for key, name, filename, scale in MODELS:
            path = checkpoint if key == "mnv2ft" else checkpoint.parent / filename
            if not path.is_file():
                continue
            try:
                if key == "mnv2ft":
                    model = load_models(path.resolve())
                    probabilities, heat = primary_outputs(model, rgb / scale)
                    if heat.max() > 1e-8:
                        heatmap = Image.fromarray(np.uint8(heat / heat.max() * 255))
                        cam = heatmap_on_study(heatmap, dims, plane, index)
                else:
                    probabilities = load_classifier(path.resolve())(rgb / scale, training=False)[0].numpy()
                if not np.isfinite(probabilities).all() or not np.isclose(probabilities.sum(), 1, atol=.01):
                    raise RuntimeError("Expected four probability scores.")
                results.append({
                    "id": key, "name": name, "probs": probabilities.tolist(),
                    "pred": CLASS_KEYS[int(np.argmax(probabilities))],
                })
            except Exception:
                logger.exception("MRI classifier failed: %s", key)
                notes.append(f"{name} could not complete inference.")
        raw_masks = {}
        if flair is not None:
            for key, (name, loss, filename) in SEGMENTERS.items():
                path = checkpoint.parent / filename
                if not path.is_file():
                    continue
                try:
                    pixels = predict_mask(flair, load_segmenter(path.resolve()))
                    raw_masks[key] = pixels
                    masks[key] = {"name": name, "loss": loss, "mask_b64": payload(pixels),
                                  "positive_voxels": int(np.count_nonzero(pixels)),
                                  "status": "approximation", "dice": None, "iou": None,
                                  "metric_type": None}
                except Exception:
                    logger.exception("MRI segmenter failed: %s", key)
                    notes.append(f"{name} could not complete inference.")

    if not masks:
        notes.append("Trained U-Net masks require the checkpoint files and a FLAIR input.")
    if results:
        notes.append(f"Classifiers analyzed {plane} slice {index + 1} of {slice_count} ({modality}).")
        if depth > 1:
            notes.append("The 2D scores describe the selected slice. Volume formats are rescaled for display before inference.")
    if {"baseline", "experimental"}.issubset(raw_masks):
        left = raw_masks["baseline"]
        right = raw_masks["experimental"]
        if left.size and left.shape == right.shape:
            a = left > 0
            b = right > 0
            intersection = int(np.count_nonzero(a & b))
            union = int(np.count_nonzero(a | b))
            denominator = int(np.count_nonzero(a)) + int(np.count_nonzero(b))
            if denominator > 0:
                dice = 2.0 * intersection / denominator
                iou = intersection / union
                for key in ("baseline", "experimental"):
                    masks[key]["dice"] = round(float(dice), 3)
                    masks[key]["iou"] = round(float(iou), 3)
                    masks[key]["metric_type"] = "inter_model_agreement"
                notes.append("No reference mask supplied. Dice and IoU measure inter-model agreement between Baseline and Experimental U-Net masks, not ground-truth accuracy.")
            else:
                notes.append("Both U-Net masks are empty on this input; inter-model overlap is undefined.")
    return results, masks, payload(cam) if cam is not None else None, notes


def sanitize_image_name(value):
    if not isinstance(value, str):
        return None
    name = value.replace("\\", "/").rsplit("/", 1)[-1]
    name = re.sub(r"[\x00-\x1f\x7f]+", "", name).strip()
    name = re.sub(r"\s+", " ", name)
    return name[:120] or None


def recorded_result(
    models, masks, dims, modality, index, plane="axial",
    image_name=None, has_reference=False, gradcam_available=False,
):
    segmentation = {
        key: {
            "model": value["name"],
            "loss": value.get("loss"),
            "positive_voxels": value["positive_voxels"],
            "dice": value.get("dice"),
            "iou": value.get("iou"),
            "metric_type": value.get("metric_type"),
        }
        for key, value in masks.items()
    }
    agreement = None
    for value in masks.values():
        if value.get("metric_type") == "inter_model_agreement" and value.get("dice") is not None:
            agreement = {
                "dice": value["dice"],
                "iou": value["iou"],
                "metric_type": "inter_model_agreement",
                "models": sorted(masks.keys()),
            }
            break
    result = {
        "image_name": image_name,
        "model": models[0]["name"] if models else "U-Net segmentation",
        "label": LABELS[CLASS_KEYS.index(models[0]["pred"])] if models else "Segmentation completed",
        "score": max(models[0]["probs"]) if models else None,
        "scores": dict(zip(LABELS, models[0]["probs"])) if models else {},
        "classifiers": models,
        "segmentation": segmentation,
        "agreement": agreement,
        "reference_mask_provided": bool(has_reference),
        "gradcam_available": bool(gradcam_available),
        "input": {
            "dimensions": dims, "modality": modality, "plane": plane, "slice": index + 1,
            "slice_count": dims[::-1][PLANE_AXES[plane]],
            **({"axial_slice": index + 1} if plane == "axial" else {}),
        },
    }
    return result
