FROM golang:1.24-alpine AS builder
WORKDIR /app
COPY go.mod go.sum* ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -ldflags="-s -w" -trimpath -o /integrations-api ./cmd/server

FROM golang:1.24-alpine AS dev
RUN apk add --no-cache ca-certificates wget
WORKDIR /app
COPY go.mod go.sum* ./
RUN go mod download
COPY . .
EXPOSE 8095
CMD ["sh", "-c", "pid=''; prev=''; trap 'test -n \"$pid\" && kill $pid 2>/dev/null || true; exit 0' INT TERM; while true; do sum=$(find . -type f \\( -name '*.go' -o -name 'go.mod' -o -name 'go.sum' \\) -exec sha256sum {} + 2>/dev/null | sort | sha256sum); if [ \"$sum\" != \"$prev\" ]; then echo '[integrations-go] building...'; if CGO_ENABLED=0 go build -o /tmp/integrations-api ./cmd/server; then prev=\"$sum\"; test -n \"$pid\" && kill $pid 2>/dev/null && wait $pid 2>/dev/null || true; /tmp/integrations-api & pid=$!; fi; fi; sleep 1.5; done"]

FROM alpine:3.21
RUN apk add --no-cache ca-certificates wget \
  && addgroup -S stockly \
  && adduser -S -G stockly stockly
WORKDIR /app
COPY --from=builder /integrations-api /app/integrations-api
RUN chown -R stockly:stockly /app
USER stockly
EXPOSE 8095
CMD ["/app/integrations-api"]
