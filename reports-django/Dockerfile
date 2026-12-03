FROM python:3.13-slim

WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

EXPOSE 8001
CMD ["sh", "-c", "python manage.py migrate --noinput && (python manage.py sync_orders || true) && gunicorn config.wsgi:application --bind 0.0.0.0:8001 --workers 2"]
