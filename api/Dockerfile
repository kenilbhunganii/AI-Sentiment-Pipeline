# Build from the REPO ROOT:  docker build -f api/Dockerfile -t sentiment-api:1.0.0 .
# ---- stage 1: build the virtualenv (build tools never reach the final image) ----
FROM python:3.12-slim AS builder
ENV PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1
RUN python -m venv /opt/venv
COPY api/requirements.txt /tmp/requirements.txt
RUN /opt/venv/bin/pip install -r /tmp/requirements.txt \
    && find /opt/venv -name "__pycache__" -type d -prune -exec rm -rf {} + \
    && find /opt/venv -name "tests" -type d -prune -exec rm -rf {} +

# ---- stage 2: slim runtime, non-root ----
FROM python:3.12-slim
ENV PATH="/opt/venv/bin:$PATH" PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 \
    MODEL_VERSION=1.0.0 MODEL_PATH=/app/model/model-1.0.0.joblib
RUN groupadd --system --gid 10001 app && useradd --system --uid 10001 --gid app --no-create-home app
WORKDIR /app
COPY --from=builder /opt/venv /opt/venv
COPY api/main.py api/schemas.py api/VERSION ./
COPY model/model-1.0.0.joblib ./model/model-1.0.0.joblib
USER 10001
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=3s --start-period=15s --retries=3 \
    CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=2).status==200 else 1)"
# 1 worker: the container is 0.25 vCPU / 0.5 GiB and scales out via replicas instead
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1", "--no-server-header"]
