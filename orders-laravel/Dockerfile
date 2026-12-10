FROM php:8.4-cli-alpine

RUN apk add --no-cache libpq sqlite-libs oniguruma \
    && apk add --no-cache --virtual .build-deps $PHPIZE_DEPS postgresql-dev sqlite-dev oniguruma-dev \
    && docker-php-ext-install pdo pdo_pgsql pdo_sqlite mbstring pcntl \
    && pecl install redis \
    && docker-php-ext-enable redis \
    && apk del .build-deps \
    && rm -rf /tmp/pear

COPY --from=composer:2 /usr/bin/composer /usr/bin/composer

WORKDIR /var/www/html
COPY composer.json composer.lock* ./
RUN composer install --no-dev --no-interaction --prefer-dist --no-scripts --no-progress \
    && rm -rf /root/.composer/cache

COPY . .
RUN composer dump-autoload --optimize --no-dev \
    && rm -f /usr/bin/composer \
    && rm -rf /root/.composer

EXPOSE 8000
ENV PHP_CLI_SERVER_WORKERS=4
CMD ["sh", "-c", "if [ -z \"$VERCEL\" ]; then php artisan migrate --force && php artisan db:seed --force; fi; cd /var/www/html/public && exec php -S 0.0.0.0:${PORT:-8000} ../vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php"]
