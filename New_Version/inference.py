"""Single-slice inference for the fine-tuned MobileNetV2 from the dataset audit."""
import base64
from functools import lru_cache
from io import BytesIO

from PIL import Image, UnidentifiedImageError

LABELS = ("Glioma", "Meningioma", "No tumour", "Pituitary")
MAX_BYTES = 10 * 1024 * 1024
MAX_PIXELS = 16_000_000


def read_slice(stream):
    data = stream.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise ValueError("Choose an image smaller than 10 MB.")
    try:
        with Image.open(BytesIO(data), formats=("PNG", "JPEG")) as image:
            if image.width * image.height > MAX_PIXELS or getattr(image, "n_frames", 1) != 1:
                raise ValueError("Choose a single MRI slice under 16 megapixels.")
            return image.convert("RGB").resize((224, 224), Image.Resampling.NEAREST)
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as exc:
        raise ValueError("Choose a readable PNG or JPEG MRI slice.") from exc


@lru_cache(maxsize=1)
def load_models(checkpoint):
    import tensorflow as tf

    model = tf.keras.models.load_model(checkpoint, compile=False, safe_mode=True)
    if model.input_shape[1:] != (224, 224, 3) or model.output_shape[-1] != 4:
        raise RuntimeError("Unexpected MobileNetV2 input or output shape.")
    backbone = model.get_layer("mobilenetv2_1.00_224")
    extractor = tf.keras.Model(backbone.input, backbone.get_layer("out_relu").output)
    inputs = tf.keras.Input((224, 224, 3))
    features = extractor(model.get_layer("rescaling")(inputs), training=False)
    output = features
    for name in ("global_average_pooling2d", "dense", "dropout", "dense_1"):
        output = model.get_layer(name)(output)
    return tf.keras.Model(inputs, [features, output])


def primary_outputs(model, batch):
    import numpy as np
    import tensorflow as tf

    with tf.GradientTape() as tape:
        features, predictions = model(batch, training=False)
        label_index = int(tf.argmax(predictions[0]))
        score = predictions[:, label_index]
    probabilities = predictions[0].numpy()
    if not np.isfinite(probabilities).all() or not np.isclose(probabilities.sum(), 1, atol=.01):
        raise RuntimeError("Expected four probability scores from MobileNetV2.")
    gradients = tape.gradient(score, features)
    if gradients is None:
        raise RuntimeError("The checkpoint produced no Grad-CAM gradient.")
    weights = tf.reduce_mean(gradients, axis=(1, 2), keepdims=True)
    heat = tf.nn.relu(tf.reduce_sum(features * weights, axis=-1))[0].numpy()
    if not np.isfinite(heat).all():
        raise RuntimeError("The checkpoint produced an invalid Grad-CAM heatmap.")
    return probabilities, heat


def classify(image, checkpoint):
    import numpy as np

    model = load_models(checkpoint.resolve())
    # The final audit (cell 455) uses [0, 1] RGB and the built-in rescaling layer.
    batch = np.asarray(image, dtype=np.float32)[None] / 255.0
    probabilities, heat = primary_outputs(model, batch)
    label_index = int(np.argmax(probabilities))
    overlay = None
    if heat.max() > 1e-8:
        heatmap = Image.fromarray(np.uint8(heat / heat.max() * 166)).resize(image.size, Image.Resampling.BILINEAR)
        visual = Image.composite(Image.new("RGB", image.size, "#23cfb8"), image, heatmap)
        buffer = BytesIO()
        visual.save(buffer, format="PNG")
        overlay = "data:image/png;base64," + base64.b64encode(buffer.getvalue()).decode("ascii")
    return {
        "label": LABELS[label_index],
        "score": float(probabilities[label_index]),
        "scores": dict(zip(LABELS, map(float, probabilities))),
        "model": "Fine-tuned MobileNetV2",
    }, overlay
