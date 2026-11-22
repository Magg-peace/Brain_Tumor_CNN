import base64
import os
import time
from contextlib import asynccontextmanager
from io import BytesIO
from pathlib import Path
from typing import Any

import numpy as np
import tensorflow as tf
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from PIL import Image, UnidentifiedImageError


CLASS_NAMES = ("glioma", "meningioma", "notumor", "pituitary")
CLASS_LABELS = {
    "glioma": "Glioma",
    "meningioma": "Meningioma",
    "notumor": "No Tumor",
    "pituitary": "Pituitary",
}
MAX_UPLOAD_BYTES = 16 * 1024 * 1024
MODEL_PATH = Path(
    os.environ.get(
        "MODEL_PATH",
        Path(__file__).parent / "models" / "mobilenetv2_finetuned_best.keras",
    )
)
UNET_WEIGHTS_PATH = Path(
    os.environ.get(
        "UNET_WEIGHTS_PATH",
        Path(__file__).parent / "models" / "best_unet.weights.h5",
    )
)
UNET_EXPERIMENTAL_WEIGHTS_PATH = Path(
    os.environ.get(
        "UNET_EXPERIMENTAL_WEIGHTS_PATH",
        Path(__file__).parent / "models" / "experimental_unet_dice_bce.weights.h5",
    )
)


def build_gradcam_model(model: tf.keras.Model) -> tf.keras.Model:
    backbone = next(
        (
            layer
            for layer in model.layers
            if isinstance(layer, tf.keras.Model)
            and len(layer.output_shape) == 4
        ),
        None,
    )
    if backbone is None:
        raise RuntimeError("Could not find a spatial feature layer for Grad-CAM.")

    inputs = tf.keras.Input(shape=model.input_shape[1:])
    values = inputs
    feature_maps = None
    for layer in model.layers[1:]:
        values = layer(values, training=False)
        if layer is backbone:
            feature_maps = values

    if feature_maps is None:
        raise RuntimeError("Could not connect the Grad-CAM feature layer.")
    return tf.keras.Model(inputs, [feature_maps, values])


def make_gradcam_png(heatmap: np.ndarray) -> str:
    gray = Image.fromarray(np.uint8(np.clip(heatmap, 0, 1) * 255))
    gray = gray.resize((224, 224), Image.Resampling.BILINEAR)
    values = np.asarray(gray, dtype=np.float32) / 255.0
    red = np.clip(1.5 - np.abs(4 * values - 3), 0, 1)
    green = np.clip(1.5 - np.abs(4 * values - 2), 0, 1)
    blue = np.clip(1.5 - np.abs(4 * values - 1), 0, 1)
    alpha = np.where(values >= 0.18, values * 190, 0)
    rgba = np.stack(
        [red * 255, green * 255, blue * 255, alpha], axis=-1
    ).astype(np.uint8)
    output = BytesIO()
    Image.fromarray(rgba, mode="RGBA").save(output, format="PNG")
    return base64.b64encode(output.getvalue()).decode("ascii")


def make_mask_png(mask: np.ndarray) -> str:
    mask_uint8 = np.clip(mask * 255.0, 0, 255).astype(np.uint8)
    output = BytesIO()
    Image.fromarray(mask_uint8, mode="L").save(output, format="PNG")
    return base64.b64encode(output.getvalue()).decode("ascii")


@asynccontextmanager
async def lifespan(app: FastAPI):
    if not MODEL_PATH.is_file():
        raise RuntimeError(
            f"Keras model file not found: {MODEL_PATH}. Set MODEL_PATH to a "
            "four-class .keras checkpoint exported by the notebook."
        )

    model = tf.keras.models.load_model(MODEL_PATH, compile=False)
    output_shape = model.output_shape
    if isinstance(output_shape, list) or output_shape[-1] != len(CLASS_NAMES):
        raise RuntimeError(
            "The configured checkpoint must return four scores ordered as "
            "glioma, meningioma, notumor, pituitary."
        )

    app.state.model = model
    app.state.gradcam_model = build_gradcam_model(model)

    weights_path = UNET_WEIGHTS_PATH
    if not weights_path.is_file() and UNET_EXPERIMENTAL_WEIGHTS_PATH.is_file():
        weights_path = UNET_EXPERIMENTAL_WEIGHTS_PATH

    app.state.unet_model = None
    app.state.unet_weights_name = None
    if weights_path.is_file():
        unet_model = build_unet_model()
        unet_model.load_weights(weights_path)
        app.state.unet_model = unet_model
        app.state.unet_weights_name = weights_path.name

    yield
    del app.state.model


app = FastAPI(title="NeuroScan MRI Inference API", lifespan=lifespan)
origins = [
    origin.strip()
    for origin in os.environ.get(
        "FRONTEND_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000"
    ).split(",")
    if origin.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


def validate_mri_like(image: Image.Image) -> str | None:
    rgb = np.asarray(
        image.convert("RGB").resize((224, 224), Image.Resampling.BILINEAR),
        dtype=np.float32,
    )
    red, green, blue = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    chroma_ratio = float(np.mean((np.max(rgb, axis=-1) - np.min(rgb, axis=-1)) / 255.0))
    luminance = 0.299 * red + 0.587 * green + 0.114 * blue

    horizontal_edges = np.abs(np.diff(luminance, axis=1)) > 30
    vertical_edges = np.abs(np.diff(luminance, axis=0)) > 30
    edge_density = float(np.mean(horizontal_edges) + np.mean(vertical_edges))

    border = np.concatenate([
        luminance[:22, :].ravel(),
        luminance[-22:, :].ravel(),
        luminance[:, :22].ravel(),
        luminance[:, -22:].ravel(),
    ])
    border_dark_ratio = float(np.mean(border < 38.0))
    mean_intensity = float(np.mean(luminance))
    center_variance = float(np.var(luminance[45:179, 45:179]))

    if chroma_ratio > 0.085:
        return "Not an MRI image: the upload is too colorful for an MRI scan."
    if edge_density >= 0.004 and center_variance >= 150.0:
        return None
    if edge_density < 0.004:
        return "Not an MRI image: the upload lacks grayscale tissue structure."
    if center_variance < 400.0:
        return "Not an MRI image: insufficient central tissue variation."
    if border_dark_ratio < 0.35 and mean_intensity > 125.0:
        return "Not an MRI image: the background and cranial framing do not resemble an MRI scan."
    if mean_intensity < 12.0:
        return "Not an MRI image: there is no sufficient tissue signal."

    return None


@app.get("/health")
def health() -> dict[str, Any]:
    return {
        "status": "ready",
        "class_order": list(CLASS_NAMES),
        "segmentation_available": app.state.unet_model is not None,
        "segmentation_weights": app.state.unet_weights_name,
    }


@app.post("/predict")
async def predict(file: UploadFile = File(...)) -> dict[str, Any]:
    if file.content_type not in {"image/jpeg", "image/png", "image/webp"}:
        raise HTTPException(
            status_code=415,
            detail="Upload a JPG, PNG, or WEBP image. DICOM/NIfTI is not supported.",
        )

    content = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Image exceeds the 16 MB limit.")

    try:
        with Image.open(BytesIO(content)) as source:
            image = source.convert("RGB")
            validation_error = validate_mri_like(image)
            if validation_error:
                raise HTTPException(status_code=422, detail=validation_error)
            image = image.resize(
                (224, 224), Image.Resampling.BILINEAR
            )
    except (UnidentifiedImageError, OSError) as exc:
        raise HTTPException(status_code=400, detail="Uploaded file is not a valid image.") from exc

    image_array = np.asarray(image, dtype=np.float32) / 255.0
    input_tensor = np.expand_dims(image_array, axis=0)
    started_at = time.perf_counter()
    with tf.GradientTape() as tape:
        feature_maps, model_scores = app.state.gradcam_model(
            input_tensor, training=False
        )
        predicted_index_tensor = tf.argmax(model_scores[0])
        target_score = model_scores[:, predicted_index_tensor]
    gradients = tape.gradient(target_score, feature_maps)
    if gradients is None:
        raise HTTPException(status_code=500, detail="Grad-CAM gradients are unavailable.")

    channel_weights = tf.reduce_mean(gradients, axis=(1, 2), keepdims=True)
    heatmap = tf.nn.relu(tf.reduce_sum(feature_maps * channel_weights, axis=-1))[0]
    heatmap = heatmap / (tf.reduce_max(heatmap) + tf.keras.backend.epsilon())
    scores = np.asarray(model_scores)[0]
    inference_ms = (time.perf_counter() - started_at) * 1000

    segmentation_mask_png = None
    segmentation_available = app.state.unet_model is not None
    if segmentation_available:
        with Image.open(BytesIO(content)) as source:
            grayscale = source.convert("L").resize((512, 512), Image.Resampling.BILINEAR)
        unet_input = np.asarray(grayscale, dtype=np.float32)[None, ..., None] / 255.0
        probability_mask = np.asarray(
            app.state.unet_model.predict(unet_input, verbose=0)[0, ..., 0],
            dtype=np.float32,
        )
        binary_mask = (probability_mask >= 0.5).astype(np.float32)
        segmentation_mask_png = make_mask_png(binary_mask)

    if scores.shape != (len(CLASS_NAMES),) or not np.isfinite(scores).all():
        raise HTTPException(status_code=500, detail="Model returned invalid class scores.")

    probabilities = np.clip(scores.astype(np.float64), 0.0, None)
    total = float(probabilities.sum())
    if total <= 0:
        raise HTTPException(status_code=500, detail="Model returned empty class scores.")
    probabilities = probabilities / total * 100.0
    predicted_index = int(np.argmax(probabilities))

    return {
        "predicted_class": CLASS_LABELS[CLASS_NAMES[predicted_index]],
        "probabilities": {
            CLASS_LABELS[class_name]: round(float(probability), 2)
            for class_name, probability in zip(CLASS_NAMES, probabilities)
        },
        "model_name": MODEL_PATH.stem,
        "inference_ms": round(inference_ms, 1),
        "gradcam_png_base64": make_gradcam_png(heatmap.numpy()),
        "gradcam_target": CLASS_LABELS[CLASS_NAMES[predicted_index]],
        "segmentation_available": segmentation_available,
        "segmentation_mask_png_base64": segmentation_mask_png,
        "segmentation_weights": app.state.unet_weights_name,
        "segmentation_threshold": 0.5,
    }


def convolution_block(inputs: tf.Tensor, filters: int) -> tf.Tensor:
    x = tf.keras.layers.Conv2D(
        filters, 3, padding="same", kernel_initializer="he_normal"
    )(inputs)
    x = tf.keras.layers.BatchNormalization()(x)
    x = tf.keras.layers.Activation("relu")(x)
    x = tf.keras.layers.Conv2D(
        filters, 3, padding="same", kernel_initializer="he_normal"
    )(x)
    x = tf.keras.layers.BatchNormalization()(x)
    x = tf.keras.layers.Activation("relu")(x)
    return x


def build_unet_model() -> tf.keras.Model:
    inputs = tf.keras.Input(shape=(512, 512, 1))
    encoder1 = convolution_block(inputs, 16)
    pool1 = tf.keras.layers.MaxPooling2D((2, 2))(encoder1)
    encoder2 = convolution_block(pool1, 32)
    pool2 = tf.keras.layers.MaxPooling2D((2, 2))(encoder2)
    encoder3 = convolution_block(pool2, 64)
    pool3 = tf.keras.layers.MaxPooling2D((2, 2))(encoder3)
    encoder4 = convolution_block(pool3, 128)
    pool4 = tf.keras.layers.MaxPooling2D((2, 2))(encoder4)

    bottleneck = convolution_block(pool4, 256)

    up1 = tf.keras.layers.UpSampling2D((2, 2))(bottleneck)
    merge1 = tf.keras.layers.Concatenate()([up1, encoder4])
    decoder1 = convolution_block(merge1, 128)

    up2 = tf.keras.layers.UpSampling2D((2, 2))(decoder1)
    merge2 = tf.keras.layers.Concatenate()([up2, encoder3])
    decoder2 = convolution_block(merge2, 64)

    up3 = tf.keras.layers.UpSampling2D((2, 2))(decoder2)
    merge3 = tf.keras.layers.Concatenate()([up3, encoder2])
    decoder3 = convolution_block(merge3, 32)

    up4 = tf.keras.layers.UpSampling2D((2, 2))(decoder3)
    merge4 = tf.keras.layers.Concatenate()([up4, encoder1])
    decoder4 = convolution_block(merge4, 16)

    outputs = tf.keras.layers.Conv2D(
        1, 1, activation="sigmoid", name="segmentation_output"
    )(decoder4)
    return tf.keras.Model(inputs, outputs, name="Brain_Tumor_U_Net")