FROM php:8.4-cli-alpine AS base

RUN apk add --no-cache libpq sqlite-libs oniguruma \
    && apk add --no-cache --virtual .build-deps $PHPIZE_DEPS postgresql-dev sqlite-dev oniguruma-dev \
    && docker-php-ext-install pdo pdo_pgsql pdo_sqlite mbstring pcntl opcache \
    && pecl install redis \
    && docker-php-ext-enable redis \
    && apk del .build-deps \
    && rm -rf /tmp/pear

COPY --from=composer:2 /usr/bin/composer /usr/bin/composer

WORKDIR /var/www/html

FROM base AS dev
COPY composer.json composer.lock* ./
RUN composer install --no-interaction --prefer-dist --no-scripts --no-progress \
    && rm -rf /root/.composer/cache
COPY . .
RUN composer dump-autoload
EXPOSE 8000
ENV PHP_CLI_SERVER_WORKERS=4
CMD ["sh", "-c", "h=$(sha256sum composer.lock 2>/dev/null | cut -d' ' -f1); if [ ! -f vendor/autoload.php ] || [ \"$(cat vendor/.composer_hash 2>/dev/null)\" != \"$h\" ]; then composer install --no-interaction --prefer-dist && echo \"$h\" > vendor/.composer_hash; fi; if [ -z \"$VERCEL\" ]; then php artisan migrate --force && php artisan db:seed --force; fi; cd /var/www/html/public && exec php -S 0.0.0.0:${PORT:-8000} ../vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php"]

FROM base AS prod
COPY composer.json composer.lock* ./
RUN composer install --no-dev --no-interaction --prefer-dist --no-scripts --no-progress \
    && rm -rf /root/.composer/cache

COPY . .
RUN composer dump-autoload --optimize --no-dev \
    && rm -f /usr/bin/composer \
    && rm -rf /root/.composer \
    && { \
      echo 'opcache.enable=1'; \
      echo 'opcache.enable_cli=1'; \
      echo 'opcache.memory_consumption=128'; \
      echo 'opcache.interned_strings_buffer=16'; \
      echo 'opcache.max_accelerated_files=10000'; \
      echo 'opcache.validate_timestamps=0'; \
    } > /usr/local/etc/php/conf.d/opcache-prod.ini

EXPOSE 8000
ENV PHP_CLI_SERVER_WORKERS=4
CMD ["sh", "-c", "if [ -z \"$VERCEL\" ]; then php artisan migrate --force && php artisan db:seed --force; fi; cd /var/www/html/public && exec php -S 0.0.0.0:${PORT:-8000} ../vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php"]
