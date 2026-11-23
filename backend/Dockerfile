FROM python:3.10-slim

ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1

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

