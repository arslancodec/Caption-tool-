# Runs the app on Hugging Face Spaces (Docker). Spaces expects the server on port 7860.
FROM python:3.11-slim

# Spaces runs the container as user 1000
RUN useradd -m -u 1000 user
USER user
ENV PATH="/home/user/.local/bin:$PATH"
WORKDIR /app

COPY --chown=user requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY --chown=user . /app

# GROQ_API_KEY comes from the Space's "Secrets" settings (an environment variable)
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "7860"]
