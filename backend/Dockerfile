FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1
# One CPU thread per Tesseract process, so parallel uploads do not fight over cores.
ENV OMP_THREAD_LIMIT=1
# Return image buffers to the system at once; glibc otherwise keeps ~100 MB per Gunicorn thread.
ENV MALLOC_MMAP_THRESHOLD_=1048576

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    libpq-dev \
    postgresql-client \
    tesseract-ocr \
    tesseract-ocr-vie \
    tesseract-ocr-eng \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt gunicorn

# Copy only runtime code; .dockerignore also excludes env files and databases.
COPY manage.py entrypoint.sh /app/
COPY hubAPI /app/hubAPI
COPY hubModels /app/hubModels
COPY hubSettings /app/hubSettings

RUN mkdir -p /app/hubAPI/imported_files
RUN chmod +x /app/entrypoint.sh

EXPOSE 8008

CMD ["/app/entrypoint.sh"]

