FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    TF_CPP_MIN_LOG_LEVEL=2 \
    TF_ENABLE_ONEDNN_OPTS=0 \
    PORT=7860 \
    HOME=/home/user \
    KERAS_HOME=/home/user/.keras

RUN useradd -m -u 1000 user && mkdir -p /home/user/.keras /app/instance && chown -R user:user /home/user /app

WORKDIR /app

COPY --chown=user:user requirements.txt requirements-model.txt ./
RUN pip install --no-cache-dir -r requirements-model.txt

COPY --chown=user:user app.py imaging.py inference.py store.py ./
COPY --chown=user:user static ./static
COPY --chown=user:user templates ./templates
COPY --chown=user:user models ./models

USER user

EXPOSE 7860

CMD ["sh", "-c", "exec gunicorn --bind 0.0.0.0:${PORT:-7860} --workers 1 --threads 4 --timeout 180 app:app"]
