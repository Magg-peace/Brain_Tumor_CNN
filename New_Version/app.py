import hashlib
import importlib.util
import json
import os
import sys
from pathlib import Path
import re
import secrets
import smtplib
import time
from email.message import EmailMessage
from functools import wraps

ROOT = Path(__file__).resolve().parent
RUNTIME = ROOT / ".runtime"
if RUNTIME.is_dir():
    sys.path.insert(0, str(RUNTIME))

from flask import Flask, Response, g, jsonify, redirect, render_template, request, send_from_directory
from werkzeug.security import check_password_hash, generate_password_hash

from inference import classify, read_slice
from store import AccountExists, load_env, open_store

load_env(ROOT / ".env")

DATA = Path(os.environ.get("NEUROVISION_DATA", ROOT / "instance")).resolve()
CHECKPOINT = Path(os.environ.get("NEUROVISION_MODEL", ROOT / "models" / "mobilenetv2_finetuned_best.keras"))
SECURE_COOKIE = os.environ.get("NEUROVISION_SECURE_COOKIE") == "1"
ROLES = {"doctor", "medres", "ml", "student", "faculty", "visitor"}
SESSION_SECONDS = 60 * 60 * 24 * 7
RESET_SECONDS = 60 * 30
DEMO_RESULT = {
    "label": "Glioma-like example",
    "score": 0.92,
    "scores": {"Glioma": 0.92, "Meningioma": 0.04, "No tumour": 0.03, "Pituitary": 0.01},
    "model": "Synthetic demonstration",
}
DATA.mkdir(parents=True, exist_ok=True)
app = Flask(__name__, static_url_path="/static")
app.config["MAX_CONTENT_LENGTH"] = 12 * 1024 * 1024


def database():
    if "store" not in g:
        g.store = open_store(DATA)
    return g.store


@app.teardown_appcontext
def close_database(_error):
    connection = g.pop("store", None)
    if connection is not None:
        connection.close()


with app.app_context():
    try:
        database().prepare()
    except Exception:
        app.logger.exception(
            "Account storage is not ready. For Supabase, run supabase/schema.sql in the SQL editor."
        )
    finally:
        close_database(None)


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def model_available():
    return CHECKPOINT.is_file() and importlib.util.find_spec("tensorflow") is not None


def now():
    return int(time.time())


def error(message, status=400):
    return jsonify(error=message), status


def fields():
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else {}


def field(data, key):
    value = data.get(key)
    return value if isinstance(value, str) else ""


def identity(user):
    return {key: user[key] for key in ("name", "email", "role")}


def record(event, user_id=None):
    database().record_event(user_id, digest(request.remote_addr or ""), event, now())


def limited(events, maximum, window=900):
    count = database().count_events(digest(request.remote_addr or ""), now() - window, events)
    return count >= maximum


def session_hash():
    return digest(request.cookies.get("nv_session", ""))


def current_user():
    return database().user_for_session(session_hash(), now())


def authenticated(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        g.user = current_user()
        if g.user is None:
            return error("Sign in to use your workspace.", 401)
        return view(*args, **kwargs)
    return wrapped


def start_session(user):
    token = secrets.token_urlsafe(32)
    db = database()
    db.delete_sessions(now(), session_hash())
    db.insert_session(digest(token), user["id"], now() + SESSION_SECONDS)
    record("Signed in", user["id"])
    db.commit()
    response = jsonify(user=identity(user))
    response.set_cookie(
        "nv_session", token, max_age=SESSION_SECONDS, httponly=True,
        samesite="Lax", secure=SECURE_COOKIE,
    )
    return response


@app.before_request
def protect_mutations():
    if request.path.startswith("/api/") and request.method == "POST":
        if request.headers.get("X-Neurovision") != "workspace":
            return error("This action must be made from the workspace.", 403)


@app.after_request
def headers(response):
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; "
        "script-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
    )
    if request.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    if request.path.startswith("/static/imaging/") or request.path == "/static/app.js":
        response.headers["Cache-Control"] = "no-cache"
    if request.path == "/imaging/":
        frame_ancestors = "'self'" if request.args.get("embed") == "1" else "'none'"
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; script-src 'self' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; "
             "img-src 'self' data: blob:; worker-src 'self' blob:; frame-src 'self' blob:; connect-src 'self'; "
            f"object-src 'none'; frame-ancestors {frame_ancestors}; base-uri 'none'"
        )
        response.headers["Cache-Control"] = "no-store"
    return response


@app.errorhandler(413)
def too_large(_error):
    if request.path == "/api/imaging/analyze":
        return error("The analysis input is larger than the supported volume limit.", 413)
    return error("Choose an image smaller than 10 MB.", 413)


@app.get("/")
@app.get("/workspace")
def index():
    response = send_from_directory(ROOT / "templates", "index.html")
    response.headers["Cache-Control"] = "no-cache"
    return response


@app.get("/api/session")
def session_state():
    user = current_user()
    return jsonify(
        user=identity(user) if user else None,
        modelAvailable=model_available(),
    )


@app.post("/api/signup")
def signup():
    data = fields()
    name = field(data, "name").strip()
    email = field(data, "email").strip().casefold()
    role = field(data, "role")
    password = field(data, "password")
    if not 1 <= len(name) <= 80 or len(email) > 254 or not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        return error("Enter your name and a valid email address.")
    if role not in ROLES or not 8 <= len(password) <= 128:
        return error("Choose a role and use a password between 8 and 128 characters.")
    db = database()
    if limited(("Signup attempt",), 8):
        return error("Too many attempts. Try again in 15 minutes.", 429)
    record("Signup attempt")
    db.commit()
    try:
        user = db.insert_user(name, email, generate_password_hash(password), role, now())
    except AccountExists:
        return error("An account already exists for this email. Sign in or reset your password.", 409)
    record("Account created", user["id"])
    return start_session(user)


@app.post("/api/login")
def login():
    data = fields()
    email = field(data, "email").strip().casefold()
    password = field(data, "password")
    if limited(("Sign-in failed",), 12):
        return error("Too many attempts. Try again in 15 minutes.", 429)
    user = database().user_by_email(email)
    if not 1 <= len(password) <= 128 or not user or not check_password_hash(user["password"], password):
        record("Sign-in failed")
        database().commit()
        return error("Check your email address and password.", 401)
    return start_session(user)


@app.post("/api/logout")
@authenticated
def logout():
    database().delete_session(session_hash())
    record("Signed out", g.user["id"])
    database().commit()
    response = jsonify(ok=True)
    response.delete_cookie("nv_session", httponly=True, samesite="Lax", secure=SECURE_COOKIE)
    return response


@app.post("/api/role")
@authenticated
def change_role():
    role = field(fields(), "role")
    if role not in ROLES:
        return error("Choose a workspace role.")
    database().update_role(g.user["id"], role)
    database().commit()
    return jsonify(user={**identity(g.user), "role": role})


def send_reset(email, token):
    base_url = os.environ.get("NEUROVISION_URL", f"http://127.0.0.1:{os.environ.get('PORT', '8000')}").rstrip("/")
    url = f"{base_url}/#reset={token}"
    message = EmailMessage()
    message["Subject"] = "Reset your NeuroVision AI password"
    message["To"] = email
    message["From"] = os.environ.get("SMTP_FROM", "neurovision@localhost")
    message.set_content(f"Reset your NeuroVision AI password within 30 minutes:\n\n{url}\n")
    host = os.environ.get("SMTP_HOST")
    if host:
        with smtplib.SMTP(host, int(os.environ.get("SMTP_PORT", "587")), timeout=10) as smtp:
            smtp.starttls()
            if os.environ.get("SMTP_USER"):
                smtp.login(os.environ["SMTP_USER"], os.environ["SMTP_PASSWORD"])
            smtp.send_message(message)
    else:
        outbox = DATA / "outbox"
        outbox.mkdir(exist_ok=True)
        (outbox / f"reset-{secrets.token_hex(8)}.eml").write_bytes(message.as_bytes())


@app.post("/api/forgot")
def forgot():
    email = field(fields(), "email").strip().casefold()
    if limited(("Reset requested",), 6):
        return error("Too many requests. Try again in 15 minutes.", 429)
    db = database()
    record("Reset requested")
    user = db.user_by_email(email)
    token = secrets.token_urlsafe(32) if user else None
    if user:
        db.clear_resets(user["id"], now())
        db.insert_reset(digest(token), user["id"], now() + RESET_SECONDS)
    db.commit()
    if token:
        try:
            send_reset(email, token)
        except (OSError, KeyError, ValueError, smtplib.SMTPException):
            db.delete_reset(digest(token))
            db.commit()
            app.logger.exception("Reset delivery failed")
    return jsonify(localDelivery=not bool(os.environ.get("SMTP_HOST")))


@app.post("/api/reset")
def reset():
    data = fields()
    token = field(data, "token")
    password = field(data, "password")
    if not 8 <= len(password) <= 128:
        return error("Use a password between 8 and 128 characters.")
    db = database()
    user_id = db.consume_reset(digest(token), now())
    if user_id is None:
        db.rollback()
        return error("This reset link has expired or has already been used.")
    db.update_password(user_id, generate_password_hash(password))
    db.delete_user_sessions(user_id)
    record("Password reset", user_id)
    db.commit()
    response = jsonify(ok=True)
    response.delete_cookie("nv_session", httponly=True, samesite="Lax", secure=SECURE_COOKIE)
    return response


def study_data(row):
    result = row["result"]
    if isinstance(result, str):
        result = json.loads(result)
    return {**dict(row), "result": result}


@app.get("/api/studies")
@authenticated
def studies():
    return jsonify(studies=database().list_studies(g.user["id"]))


@app.get("/api/activity")
@authenticated
def activity():
    return jsonify(events=database().list_activity(g.user["id"]))


@app.post("/api/studies")
@authenticated
def create_study():
    preview = None
    if request.mimetype == "application/json" and field(fields(), "source") == "demo":
        source, title, result = "demo", "Synthetic MRI study", DEMO_RESULT
    else:
        if not model_available():
            return error("Live inference requires the MobileNetV2 checkpoint and TensorFlow. You can run the sample study now.", 503)
        upload = request.files.get("image")
        if not upload:
            return error("Choose a PNG or JPEG MRI slice.")
        try:
            image = read_slice(upload.stream)
            result, preview = classify(image, CHECKPOINT)
        except ValueError as exc:
            return error(str(exc))
        except Exception:
            app.logger.exception("Model inference failed")
            return error("Inference failed. Check the configured checkpoint and server log.", 503)
        source, title = "live", "Uploaded MRI slice"
    return jsonify(study=save_study(title, source, result), overlay=preview), 201


def save_study(title, source, result):
    db = database()
    saved = db.insert_study(g.user["id"], title, source, result, now())
    db.commit()
    return saved


@app.get("/imaging/")
def advanced_imaging():
    user = current_user()
    embedded = request.args.get("embed") == "1"
    if user is None:
        return error("Sign in to use your workspace.", 401) if embedded else redirect("/?signin=1&open=imaging")
    return render_template("imaging.html", role=user["role"], embedded=embedded)


@app.get("/api/imaging/health")
@authenticated
def imaging_health():
    if importlib.util.find_spec("tensorflow") is None:
        return jsonify(status="unavailable", classifiers=[], segmenters=[])
    from imaging import MODELS, SEGMENTERS

    classifiers = [
        key for key, _, filename, _ in MODELS
        if (CHECKPOINT if key == "mnv2ft" else CHECKPOINT.parent / filename).is_file()
    ]
    segmenters = [key for key, (_, _, filename) in SEGMENTERS.items() if (CHECKPOINT.parent / filename).is_file()]
    return jsonify(status="ok" if classifiers or segmenters else "unavailable",
                   classifiers=classifiers, segmenters=segmenters)


@app.post("/api/imaging/analyze")
@authenticated
def analyze_imaging():
    from imaging import MAX_VOXELS, analyze, plane_shape, read_volume, recorded_result, sanitize_image_name, volume_metadata

    request.max_content_length = MAX_VOXELS + 1_500_000
    if importlib.util.find_spec("tensorflow") is None:
        return error("The TensorFlow runtime is unavailable.", 503)
    try:
        meta = json.loads(request.form.get("study", ""))
        if not isinstance(meta, dict):
            raise ValueError("Missing study information.")
        dims, modality, index, plane, orientation = volume_metadata(meta)
        image_name = sanitize_image_name(meta.get("name"))
        has_reference = bool(meta.get("has_reference"))
        width, height, depth = dims
        if not request.files.get("slice"):
            raise ValueError("Choose a slice to analyze.")
        pixels = read_volume(request.files["slice"], plane_shape(dims, plane))
        if orientation == "stored":
            pixels = pixels[::-1]
        flair = read_volume(request.files["flair"], (depth, height, width)) if request.files.get("flair") else None
    except (ValueError, TypeError) as exc:
        return error(str(exc))
    classifiers, masks, cam, notes = analyze(pixels, flair, dims, modality, index, CHECKPOINT, app.logger, plane)
    if not classifiers and not masks:
        return error(next(iter(notes), "No trained model completed this analysis."), 503)
    result = recorded_result(
        classifiers, masks, dims, modality, index, plane,
        image_name=image_name, has_reference=has_reference, gradcam_available=(cam is not None),
    )
    saved = save_study(image_name or "Uploaded MRI study", "live", result)
    return jsonify(
        classification={"models": classifiers} if classifiers else None,
        segmentation=masks, gradcam_b64=cam, cam_slice=index, cam_plane=plane, notes=notes, study=saved,
    )


@app.post("/api/imaging/sample")
@authenticated
def save_imaging_sample():
    from imaging import CLASS_KEYS, LABELS

    data = fields()
    sample = field(data, "sample")
    scores = data.get("scores")
    if sample not in {"glioma", "meningioma", "pituitary"} or not isinstance(scores, list) or len(scores) != 4:
        return error("Choose a synthetic study.")
    if any(type(score) not in (float, int) or not 0 <= score <= 1 for score in scores):
        return error("Expected four simulated scores.")
    if abs(sum(scores) - 1) > .001:
        return error("Expected normalized simulated scores.")
    peak = max(scores)
    label = LABELS[CLASS_KEYS.index(sample)]
    sample_title = f"Synthetic MRI: {label}"
    result = {
        "image_name": sample_title,
        "model": "Synthetic demonstration",
        "label": LABELS[scores.index(peak)] + " (simulated)",
        "score": peak,
        "scores": dict(zip(LABELS, scores)),
        "reference_mask_provided": True,
    }
    return jsonify(study=save_study(sample_title, "demo", result)), 201


@app.get("/api/studies/<int:study_id>/report")
@authenticated
def report(study_id):
    row = database().get_study(study_id, g.user["id"])
    if row is None:
        return error("Study not found.", 404)
    return Response(
        json.dumps(study_data(row), indent=2) + "\n", mimetype="application/json",
        headers={"Content-Disposition": f'attachment; filename="neurovision-study-{study_id}.json"'},
    )


@app.get("/static/imaging/reference.js")
def imaging_reference_bundle():
    path = ROOT / "static" / "imaging" / "reference.js"
    text = path.read_text(encoding="utf-8")
    replacements = {
        "n?.segmentation.gtAvailable?(0,$.jsx)(": "Array.isArray(n?.segmentation?.models)&&n?.segmentation.gtAvailable?(0,$.jsx)(",
        "focus:[`education`,`viewer`,`3d`,`about`]": "focus:[`education`,`viewer`,`3d`]",
        "focus:[`classification`,`segmentation`,`gradcam`,`results`,`education`,`about`]": "focus:[`classification`,`segmentation`,`gradcam`,`results`,`education`]",
        "focus:[`about`,`results`,`segmentation`,`3d`,`classification`,`viewer`]": "focus:[`results`,`segmentation`,`3d`,`classification`,`viewer`]",
        "focus:[`viewer`,`segmentation`,`3d`,`results`,`reports`,`about`]": "focus:[`viewer`,`segmentation`,`3d`,`results`,`reports`]",
        "n?.segmentation.gtAvailable?": "Array.isArray(n?.segmentation?.models)&&n?.segmentation.gtAvailable?",
        "n?.segmentation?.gtAvailable?": "Array.isArray(n?.segmentation?.models)&&n?.segmentation?.gtAvailable?",
        "n?.segmentation.models.map": "(Array.isArray(n?.segmentation?.models)?n.segmentation.models:[]).map",
        "n.segmentation.models.map": "(Array.isArray(n?.segmentation?.models)?n.segmentation.models:[]).map",
    }
    for old, new in replacements.items():
        text = text.replace(old, new)
    seg_start = text.find("a===`seg`&&")
    seg_end = text.find("a===`export`", seg_start) if seg_start >= 0 else -1
    if seg_start >= 0 and seg_end >= 0:
        safe_segment_metrics = "a===`seg`&&(0,$.jsx)(`div`,{className:`grid g2`,children:[(0,$.jsxs)(`div`,{className:`card`,children:[(0,$.jsx)(`h2`,{children:`U-Net models`}),(0,$.jsx)(`p`,{children:`Baseline U-Net — best_unet.weights.h5`}),(0,$.jsx)(`p`,{children:`Experimental U-Net — experimental_unet_dice_bce.weights.h5`}),(0,$.jsx)(`p`,{children:`Dice / IoU: inter-model approximation only; no ground-truth validation.`})]}),(0,$.jsxs)(`div`,{className:`card`,children:[(0,$.jsx)(`h2`,{children:`Live metrics — current study`}),(0,$.jsx)(`p`,{children:`Open an uploaded or synthetic study to view its model overlap values.`})]})]}),"
        text = text[:seg_start] + safe_segment_metrics + text[seg_end:]
    text += "\n;(()=>{const show=()=>{let p=document.querySelector('.page');if(!p)return;let old=document.getElementById('safe-seg-metrics');if(old)return;let d=document.createElement('div');d.id='safe-seg-metrics';d.className='grid g2';d.innerHTML='<section class=\"card\"><h2>U-Net models</h2><p><b>Baseline U-Net</b><br>best_unet.weights.h5</p><p><b>Experimental U-Net</b><br>experimental_unet_dice_bce.weights.h5</p></section><section class=\"card\"><h2>Prototype metrics</h2><p><b>Dice / IoU:</b> Inter-model approximation only.</p><p>No ground-truth validation is available for uploaded PNG/JPG scans.</p></section>';p.appendChild(d)};const bind=()=>document.querySelectorAll('button').forEach(b=>{if(b.textContent?.includes('Segmentation metrics')){b.addEventListener('click',e=>{e.preventDefault();e.stopImmediatePropagation();show()},true)}});bind();new MutationObserver(bind).observe(document.documentElement,{childList:true,subtree:true})})();\n"
    return Response(text, mimetype="text/javascript", headers={"Cache-Control": "no-cache"})


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=int(os.environ.get("PORT", "8000")))
