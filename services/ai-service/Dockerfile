# Production Dockerfile for Python AI Service & Celery Worker
FROM python:3.11-slim

WORKDIR /app

# Install system dependencies (curl and ca-certificates for healthchecks)
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    && rm -rf /var/lib/apt/lists/*

# Copy dependency definition and install Python packages
COPY requirements.txt* services/ai-service/requirements.txt* ./
RUN pip install --no-cache-dir -r requirements.txt

# Copy application source code
COPY . .

# Set PYTHONPATH to support both root and subfolder contexts
ENV PYTHONPATH=/app:/app/services/ai-service

EXPOSE 8083

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8083"]
