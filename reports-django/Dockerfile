FROM python:3.13-slim AS base

WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

FROM base AS dev
EXPOSE 8001
CMD ["sh", "-c", "python manage.py migrate --noinput && (python manage.py sync_orders || true) && exec gunicorn config.wsgi:application --bind 0.0.0.0:8001 --workers 2 --reload"]

FROM base AS prod
EXPOSE 8001
CMD ["sh", "-c", "python manage.py migrate --noinput && (python manage.py sync_orders || true) && gunicorn config.wsgi:application --bind 0.0.0.0:8001 --workers 2"]
