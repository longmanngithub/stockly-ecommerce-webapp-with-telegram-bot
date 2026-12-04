FROM php:8.4-cli-alpine

RUN apk add --no-cache postgresql-dev libpq sqlite-dev icu-dev oniguruma-dev \
    && docker-php-ext-install pdo pdo_pgsql pdo_sqlite mbstring pcntl \
    && apk add --no-cache $PHPIZE_DEPS \
    && pecl install redis \
    && docker-php-ext-enable redis \
    && apk del $PHPIZE_DEPS

COPY --from=composer:2 /usr/bin/composer /usr/bin/composer

WORKDIR /var/www/html
COPY composer.json composer.lock* ./
RUN composer install --no-interaction --prefer-dist --no-scripts

COPY . .
RUN composer dump-autoload --optimize

EXPOSE 8000
ENV PHP_CLI_SERVER_WORKERS=4
CMD ["sh", "-c", "if [ -z \"$VERCEL\" ]; then php artisan migrate --force && php artisan db:seed --force; fi; cd /var/www/html/public && exec php -S 0.0.0.0:${PORT:-8000} ../vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php"]
